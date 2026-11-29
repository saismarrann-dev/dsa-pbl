#include "smp.h"
#include <string.h>

const char *const smp_event_names[] = {"PLACE", "DISPATCH", "PREEMPT", "BLOCK", "WAKE", "COMPLETE", "MIGRATE", "STEAL"};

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

static void event(SmpRun *run, SmpEventKind kind, int task, int from, int to) {
    if (run->event_count == SMP_MAX_EVENTS) return;
    run->events[run->event_count++] = (SmpEvent){run->time, run->tasks[task].pid, kind, from, to};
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

static void dispatch(SmpRun *run) {
    for (int core = 0; core < run->cores; core++) {
        if (run->running[core] >= 0) continue;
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
                event(run, SMP_STEAL, task, victim, core);
            }
        }
        if (!run->queues[core].size) continue;
        int task = pop_front(&run->queues[core]);
        SmpTask *t = &run->tasks[task];
        t->state = RUNNING;
        if (t->first_run < 0) t->first_run = run->time;
        t->cores_used |= 1u << core;
        run->running[core] = task;
        run->slice[core] = run->quantum;
        run->open[core] = false;
        event(run, SMP_DISPATCH, task, core, core);
    }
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
    while (run->completed < run->task_count) {
        if (run->time > SMP_MAX_TIME) { run->truncated = true; break; }
        admit(run);
        balance(run);
        dispatch(run);
        sample(run, false);
        bool active = false;
        for (int core = 0; core < run->cores; core++) active |= run->running[core] >= 0;
        if (!active) {
            int next = next_event_time(run);
            if (next < 0) break;
            run->time = next;
            continue;
        }
        for (int core = 0; core < run->cores; core++) {
            int task = run->running[core];
            if (task < 0) continue;
            SmpTask *t = &run->tasks[task];
            if (!run->open[core]) {
                run->segments[core][run->segment_count[core]++] = (SmpSegment){t->pid, run->time, run->time};
                run->open[core] = true;
            }
            run->segments[core][run->segment_count[core] - 1].end = run->time + 1;
            t->remaining--;
            run->busy[core]++;
            run->slice[core]--;
        }
        run->time++;
        for (int core = 0; core < run->cores; core++) {
            int task = run->running[core];
            if (task < 0) continue;
            SmpTask *t = &run->tasks[task];
            if (!t->remaining) {
                t->state = COMPLETED;
                t->completion = run->time;
                run->completed++;
                event(run, SMP_COMPLETE, task, core, core);
            } else if (t->block_at && t->burst - t->remaining == t->block_at) {
                t->state = BLOCKED;
                t->wake_at = run->time + t->io_time;
                t->last_core = core;
                event(run, SMP_BLOCK, task, core, core);
            } else if (!run->slice[core]) {
                t->state = READY;
                push(&run->queues[core], task);
                event(run, SMP_PREEMPT, task, core, core);
            } else continue;
            run->running[core] = -1;
            run->open[core] = false;
        }
    }
    /* Always close the series at the makespan so charts span the whole run. */
    if (!run->sample_count || run->samples[run->sample_count - 1].time != run->time) sample(run, true);
}
