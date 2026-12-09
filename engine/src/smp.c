#define _GNU_SOURCE /* sched_getcpu on Linux */
#define _POSIX_C_SOURCE 200809L
#define _DARWIN_C_SOURCE
#include "smp.h"
#include <pthread.h>
#include <string.h>
#include <time.h>
#ifdef _WIN32
#include <windows.h>
DWORD WINAPI GetCurrentProcessorNumber(void); /* kernel32, Windows Vista and later */
#else
#include <unistd.h>
#ifdef __linux__
#include <sched.h>
#endif
#endif

const char *const smp_event_names[] = {"PLACE", "DISPATCH", "PREEMPT", "BLOCK", "WAKE", "COMPLETE", "MIGRATE", "STEAL"};
const char *const smp_span_names[] = {"TURN", "DISPATCH", "EXECUTE", "WAIT", "BOOKKEEP"};

#ifdef _WIN32
static LARGE_INTEGER clock_frequency; /* set before any thread starts */
#endif

static long long now_ns(void) {
#ifdef _WIN32
    LARGE_INTEGER counter;
    QueryPerformanceCounter(&counter);
    return (long long)(counter.QuadPart / clock_frequency.QuadPart * 1000000000LL +
                       counter.QuadPart % clock_frequency.QuadPart * 1000000000LL / clock_frequency.QuadPart);
#else
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (long long)ts.tv_sec * 1000000000LL + ts.tv_nsec;
#endif
}

/* The hardware CPU this thread is running on right now. */
static int current_cpu(void) {
#if defined(_WIN32)
    return (int)GetCurrentProcessorNumber();
#elif defined(__linux__)
    return sched_getcpu();
#else
    return -1;
#endif
}

/* Each simulated core runs on its own POSIX thread, and the threads advance
   through every time unit in lockstep. Per unit, each core thread:

     1. DISPATCH: picks the next task from its run queue, or steals one
     2. waits at the barrier; the last core to arrive records the events,
        samples queue lengths, and skips idle time
     3. EXECUTE: runs its task for one unit, then completes, blocks or preempts it
     4. waits at the barrier; the last core to arrive advances the clock, admits
        arrivals and wake-ups, and runs the periodic load balancer

   The shared bookkeeping runs inside the barrier while every other core is
   waiting, so it never races with a core. In EXECUTE every core touches only
   its own run queue, running task and timeline, so the cores run truly in
   parallel with no locks. In DISPATCH work stealing reads and changes other
   cores' queues, so the cores take turns in core order (a mutex and condition
   variable pass the turn along). That ordering makes runs reproducible: the
   same workload gives the same schedule every time, whatever order the
   operating system runs the threads in. Events a core produces go to its own
   buffer, and the bookkeeping step merges the buffers in core order, so no two
   threads ever write the shared event log. */

typedef struct Machine Machine;
typedef bool (*Step)(Machine *); /* shared bookkeeping; false ends the run */

typedef struct {
    pthread_mutex_t lock;
    pthread_cond_t opened;
    int parties, waiting;
    unsigned generation;
} Barrier;

typedef struct { int kind, task, from, to; } Pending;
typedef struct { Machine *machine; int core; pthread_t thread; } Core;

struct Machine {
    SmpRun *run;
    bool stop, execute;
    Barrier barrier;
    pthread_mutex_t turn_lock;
    pthread_cond_t turn_changed;
    int turn;
    bool ordered;  /* dispatch takes turns in core order (stealing on, cores on threads) */
    bool tracing;  /* cores are on threads: record what each thread does in wall-clock time */
    long long epoch;
    int start;     /* start gate: 0 wait, 1 run, -1 give up */
    Pending pending[MAX_CORES][2]; /* at most a steal and a dispatch, or one end-of-unit event */
    int pending_count[MAX_CORES];
    Core cores[MAX_CORES];
};

/* Called by a core's own thread: records into that core's own row of spans. */
static void span(Machine *m, int core, SmpSpanKind kind, int unit, long long start, long long end) {
    SmpRun *run = m->run;
    if (!m->tracing || run->span_count[core] == SMP_MAX_SPANS) return;
    run->spans[core][run->span_count[core]++] = (SmpSpan){kind, unit, current_cpu(), start - m->epoch, end - m->epoch};
}

/* The last thread to arrive runs step while the others wait, then opens the barrier. */
static void barrier_wait(Machine *m, Step step, int core, int unit) {
    Barrier *barrier = &m->barrier;
    long long arrived = now_ns();
    bool last = false;
    pthread_mutex_lock(&barrier->lock);
    unsigned generation = barrier->generation;
    if (++barrier->waiting == barrier->parties) {
        last = true;
        if (!step(m)) m->stop = true;
        barrier->waiting = 0;
        barrier->generation++;
        pthread_cond_broadcast(&barrier->opened);
    } else {
        while (generation == barrier->generation) pthread_cond_wait(&barrier->opened, &barrier->lock);
    }
    pthread_mutex_unlock(&barrier->lock);
    span(m, core, last ? SPAN_BOOKKEEP : SPAN_WAIT, unit, arrived, now_ns());
}

static void push(SmpQueue *queue, int task) {
    queue->items[(queue->front + queue->size) % MAX_PROCESSES] = task;
    queue->size++;
}

static int pop_front(SmpQueue *queue) {
    int task = queue->items[queue->front];
    queue->front = (queue->front + 1) % MAX_PROCESSES;
    queue->size--;
    return task;
}

/* Migration takes from the tail: the task queued most recently has the coldest cache. */
static int pop_back(SmpQueue *queue) {
    queue->size--;
    return queue->items[(queue->front + queue->size) % MAX_PROCESSES];
}

int smp_load(const SmpRun *run, int core) {
    return run->queues[core].size + (run->running[core] >= 0);
}

int smp_host_cpus(void) {
#ifdef _WIN32
    SYSTEM_INFO info;
    GetSystemInfo(&info);
    return (int)info.dwNumberOfProcessors;
#else
    long count = sysconf(_SC_NPROCESSORS_ONLN);
    return count > 0 ? (int)count : 1;
#endif
}

static void event(SmpRun *run, SmpEventKind kind, int task, int from, int to) {
    if (run->event_count == SMP_MAX_EVENTS) return;
    run->events[run->event_count++] = (SmpEvent){run->time, run->tasks[task].pid, kind, from, to};
}

/* Called by a core thread: the event waits in that core's own buffer. */
static void note(Machine *m, int core, SmpEventKind kind, int task, int from, int to) {
    m->pending[core][m->pending_count[core]++] = (Pending){kind, task, from, to};
}

/* Called by the coordinator between phases, when no core thread is running. */
static void flush(Machine *m) {
    SmpRun *run = m->run;
    for (int core = 0; core < run->cores; core++) {
        for (int i = 0; i < m->pending_count[core]; i++) {
            const Pending *p = &m->pending[core][i];
            event(run, p->kind, p->task, p->from, p->to);
            if (p->kind == SMP_COMPLETE) run->completed++;
        }
        m->pending_count[core] = 0;
    }
}

static int least_loaded(const SmpRun *run) {
    int best = 0;
    for (int core = 1; core < run->cores; core++) if (smp_load(run, core) < smp_load(run, best)) best = core;
    return best;
}

static void sample(SmpRun *run, bool force) {
    SmpSample next = {run->time, {0}};
    for (int core = 0; core < run->cores; core++) next.lengths[core] = run->queues[core].size;
    if (run->sample_count && !force) {
        SmpSample *last = &run->samples[run->sample_count - 1];
        if (!memcmp(last->lengths, next.lengths, sizeof next.lengths)) return;
        if (last->time == next.time) { *last = next; return; }
    }
    if (run->sample_count < SMP_MAX_SAMPLES) run->samples[run->sample_count++] = next;
}

static void admit(SmpRun *run) {
    for (int i = 0; i < run->task_count; i++) {
        SmpTask *task = &run->tasks[i];
        bool arrival = task->state == NEW && task->arrival <= run->time;
        bool wake = task->state == BLOCKED && task->wake_at <= run->time;
        if (!arrival && !wake) continue;
        int target = least_loaded(run);
        if (wake && smp_load(run, task->last_core) <= smp_load(run, target) + 1) target = task->last_core;
        if (wake && target != task->last_core) { task->migrations++; run->migrations++; }
        event(run, arrival ? SMP_PLACE : SMP_WAKE, i, arrival ? -1 : task->last_core, target);
        task->state = READY;
        push(&run->queues[target], i);
    }
}

static void balance(SmpRun *run) {
    if (run->balance <= 0 || run->time == 0 || run->time % run->balance || run->cores < 2) return;
    run->balances++;
    for (int guard = 0; guard < MAX_PROCESSES; guard++) {
        int busiest = -1, idlest = 0;
        for (int core = 0; core < run->cores; core++) {
            if (run->queues[core].size && (busiest < 0 || smp_load(run, core) > smp_load(run, busiest))) busiest = core;
            if (smp_load(run, core) < smp_load(run, idlest)) idlest = core;
        }
        if (busiest < 0 || smp_load(run, busiest) - smp_load(run, idlest) < 2) return;
        int task = pop_back(&run->queues[busiest]);
        push(&run->queues[idlest], task);
        run->tasks[task].migrations++;
        run->migrations++;
        event(run, SMP_MIGRATE, task, busiest, idlest);
    }
}

/* DISPATCH phase body for one core. With stealing on, the caller holds this core's turn. */
static void dispatch_core(Machine *m, int core) {
    SmpRun *run = m->run;
    if (run->running[core] >= 0) return;
    if (!run->queues[core].size && run->steal) {
        int victim = -1;
        for (int other = 0; other < run->cores; other++)
            /* Only steal from a core that is busy: an idle core will run its own queue. */
            if (other != core && run->queues[other].size && run->running[other] >= 0 &&
                (victim < 0 || run->queues[other].size > run->queues[victim].size)) victim = other;
        if (victim >= 0) {
            int task = pop_back(&run->queues[victim]);
            push(&run->queues[core], task);
            run->tasks[task].migrations++;
            run->migrations++;
            run->steals++;
            note(m, core, SMP_STEAL, task, victim, core);
        }
    }
    if (!run->queues[core].size) return;
    int task = pop_front(&run->queues[core]);
    SmpTask *t = &run->tasks[task];
    t->state = RUNNING;
    if (t->first_run < 0) t->first_run = run->time;
    t->cores_used |= 1u << core;
    run->running[core] = task;
    run->slice[core] = run->quantum;
    run->open[core] = false;
    note(m, core, SMP_DISPATCH, task, core, core);
}

static void core_dispatch(Machine *m, int core) {
    int unit = m->run->time;
    long long start = now_ns();
    if (!m->ordered) {
        dispatch_core(m, core);
        span(m, core, SPAN_DISPATCH, unit, start, now_ns());
        return;
    }
    /* Stealing reads and changes other cores' queues: take turns in core order. */
    pthread_mutex_lock(&m->turn_lock);
    while (m->turn != core) pthread_cond_wait(&m->turn_changed, &m->turn_lock);
    long long turn = now_ns();
    dispatch_core(m, core);
    m->turn++;
    pthread_cond_broadcast(&m->turn_changed);
    pthread_mutex_unlock(&m->turn_lock);
    span(m, core, SPAN_TURN, unit, start, turn);
    span(m, core, SPAN_DISPATCH, unit, turn, now_ns());
}

/* EXECUTE phase body for one core: touches only this core's own state. */
static void core_execute(Machine *m, int core) {
    SmpRun *run = m->run;
    int task = run->running[core];
    if (task < 0) return;
    SmpTask *t = &run->tasks[task];
    if (!run->open[core]) {
        run->segments[core][run->segment_count[core]++] = (SmpSegment){t->pid, run->time, run->time};
        run->open[core] = true;
    }
    int now = run->time + 1; /* the coordinator advances the clock after this phase */
    run->segments[core][run->segment_count[core] - 1].end = now;
    t->remaining--;
    run->busy[core]++;
    run->slice[core]--;
    if (!t->remaining) {
        t->state = COMPLETED;
        t->completion = now;
        note(m, core, SMP_COMPLETE, task, core, core);
    } else if (t->block_at && t->burst - t->remaining == t->block_at) {
        t->state = BLOCKED;
        t->wake_at = now + t->io_time;
        t->last_core = core;
        note(m, core, SMP_BLOCK, task, core, core);
    } else if (!run->slice[core]) {
        t->state = READY;
        push(&run->queues[core], task);
        note(m, core, SMP_PREEMPT, task, core, core);
    } else return;
    run->running[core] = -1;
    run->open[core] = false;
}

static int next_event_time(const SmpRun *run) {
    int next = -1;
    for (int i = 0; i < run->task_count; i++) {
        const SmpTask *t = &run->tasks[i];
        int at = t->state == NEW ? t->arrival : t->state == BLOCKED ? t->wake_at : -1;
        if (at >= 0 && (next < 0 || at < next)) next = at;
    }
    return next;
}

/* Start of a time unit: check whether the run is over, then admit and balance. */
static bool begin_unit(Machine *m) {
    SmpRun *run = m->run;
    if (run->completed >= run->task_count) return false;
    if (run->time > SMP_MAX_TIME) { run->truncated = true; return false; }
    admit(run);
    balance(run);
    m->turn = 0;
    return true;
}

static bool after_dispatch(Machine *m) {
    SmpRun *run = m->run;
    flush(m);
    sample(run, false);
    m->execute = false;
    for (int core = 0; core < run->cores; core++) m->execute |= run->running[core] >= 0;
    if (m->execute) return true;
    int next = next_event_time(run); /* every core is idle: jump to the next arrival or wake-up */
    if (next < 0) return false;
    run->time = next;
    return true;
}

static bool after_execute(Machine *m) {
    if (m->execute) {
        m->run->time++;
        flush(m);
    }
    return begin_unit(m);
}

static void *core_thread(void *arg) {
    Core *self = arg;
    Machine *m = self->machine;
    pthread_mutex_lock(&m->barrier.lock);
    while (!m->start) pthread_cond_wait(&m->barrier.opened, &m->barrier.lock);
    bool go = m->start > 0;
    pthread_mutex_unlock(&m->barrier.lock);
    while (go) {
        int unit = m->run->time;
        core_dispatch(m, self->core);
        barrier_wait(m, after_dispatch, self->core, unit);
        if (m->stop) break;
        unit = m->run->time; /* the bookkeeping may have skipped idle time */
        if (m->execute) {
            long long start = now_ns();
            core_execute(m, self->core);
            span(m, self->core, SPAN_EXECUTE, unit, start, now_ns());
        }
        barrier_wait(m, after_execute, self->core, unit);
        if (m->stop) break;
    }
    return NULL;
}

static void open_gate(Machine *m, int value) {
    pthread_mutex_lock(&m->barrier.lock);
    m->start = value;
    pthread_cond_broadcast(&m->barrier.opened);
    pthread_mutex_unlock(&m->barrier.lock);
}

/* Runs the cores on threads; returns how many threads ran, or 0 if they could not start. */
static int run_threads(Machine *m) {
    int cores = m->run->cores;
    m->barrier.parties = cores;
    m->ordered = m->run->steal && cores > 1;
    for (int core = 0; core < cores; core++) {
        m->cores[core] = (Core){m, core, {0}};
        if (pthread_create(&m->cores[core].thread, NULL, core_thread, &m->cores[core]) == 0) continue;
        open_gate(m, -1);
        for (int started = 0; started < core; started++) pthread_join(m->cores[started].thread, NULL);
        m->ordered = false;
        return 0;
    }
    m->tracing = true;
    m->epoch = now_ns();
    open_gate(m, 1);
    for (int core = 0; core < cores; core++) pthread_join(m->cores[core].thread, NULL);
    m->run->wall_ns = now_ns() - m->epoch;
    return cores;
}

/* Fallback when threads cannot be created: the same phases, one core after another. */
static void run_inline(Machine *m) {
    while (!m->stop) {
        for (int core = 0; core < m->run->cores; core++) core_dispatch(m, core);
        if (!after_dispatch(m)) break;
        if (m->execute) for (int core = 0; core < m->run->cores; core++) core_execute(m, core);
        if (!after_execute(m)) break;
    }
}

void smp_run(SmpRun *run, const Process *processes, int count, int cores, int quantum, int balance_interval, bool steal) {
    memset(run, 0, sizeof *run);
    run->cores = cores < 1 ? 1 : cores > MAX_CORES ? MAX_CORES : cores;
    run->quantum = quantum;
    run->balance = balance_interval;
    run->steal = steal;
    for (int core = 0; core < MAX_CORES; core++) run->running[core] = -1;
    for (int i = 0; i < count; i++) {
        const Process *p = &processes[i];
        run->tasks[run->task_count++] = (SmpTask){
            .pid = p->pid, .arrival = p->arrival, .burst = p->burst, .block_at = p->block_at,
            .io_time = p->io_time, .remaining = p->burst, .state = NEW, .first_run = -1, .completion = -1
        };
    }
#ifdef _WIN32
    QueryPerformanceFrequency(&clock_frequency);
#endif
    Machine *m = &(Machine){.run = run};
    pthread_mutex_init(&m->barrier.lock, NULL);
    pthread_cond_init(&m->barrier.opened, NULL);
    pthread_mutex_init(&m->turn_lock, NULL);
    pthread_cond_init(&m->turn_changed, NULL);
    if (begin_unit(m)) {
        run->threads = run_threads(m);
        if (!run->threads) run_inline(m);
    }
    pthread_mutex_destroy(&m->barrier.lock);
    pthread_cond_destroy(&m->barrier.opened);
    pthread_mutex_destroy(&m->turn_lock);
    pthread_cond_destroy(&m->turn_changed);
    /* Always close the series at the makespan so charts span the whole run. */
    if (!run->sample_count || run->samples[run->sample_count - 1].time != run->time) sample(run, true);
}
