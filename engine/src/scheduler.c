#include "scheduler.h"
#include <stdlib.h>
#include <string.h>

const char *const algorithm_names[] = {"FCFS", "SJF", "RR", "CFS", "PRIORITY", "MLFQ"};
const char *const status_names[] = {"INITIAL", "ACTIVE", "PAUSED", "DONE"};

void sim_tree_frame(const RBTree *tree, TreeFrame *frame) {
    const RBNode *minimum = rb_min(tree);
    frame->minimum = minimum ? minimum->process->pid : 0;
    frame->root = tree->root != &tree->nil ? tree->root->process->pid : 0;
    frame->count = 0;
    const RBNode *stack[MAX_PROCESSES];
    int depth = 0;
    const RBNode *node = tree->root;
    while (depth || node != &tree->nil) {
        while (node != &tree->nil) {
            stack[depth++] = node;
            node = node->left;
        }
        node = stack[--depth];
        frame->nodes[frame->count++] = (NodeView){
            .pid = node->process->pid,
            .left = node->left != &tree->nil ? node->left->process->pid : 0,
            .right = node->right != &tree->nil ? node->right->process->pid : 0,
            .vruntime = node->process->vruntime,
            .red = node->red
        };
        node = node->right;
    }
}

static void observe_tree(const RBTree *tree, const char *event, int pivot, void *context) {
    Simulation *simulation = context;
    if (!simulation->trace) return;
    if (simulation->trace_pending) {
        simulation->frames[0] = simulation->trace_before;
        simulation->frame_count = 1;
        simulation->trace_pending = false;
    }
    if (simulation->frame_count >= MAX_FRAMES) return;
    TreeFrame *frame = &simulation->frames[simulation->frame_count++];
    frame->event = event;
    frame->pivot = pivot;
    sim_tree_frame(tree, frame);
}

int sim_effective_priority(const Simulation *sim, const Process *process) {
    return process->priority - (sim->time - process->ready_since) / AGING_INTERVAL;
}

static bool priority_before(const Simulation *sim, const Process *a, const Process *b) {
    int first = sim_effective_priority(sim,a), second = sim_effective_priority(sim,b);
    return first != second ? first < second : a->ready_sequence < b->ready_sequence;
}

int sim_priority_rank(const Simulation *sim, const Process *ranked[MAX_PROCESSES]) {
    int count = 0;
    for (int i = 0; i < sim->total; i++) {
        const Process *p = &sim->processes[i];
        if (p->state != READY) continue;
        int position = count++;
        while (position > 0 && priority_before(sim,p,ranked[position-1])) {
            ranked[position] = ranked[position-1];
            position--;
        }
        ranked[position] = p;
    }
    return count;
}

static void ready_push(Simulation *sim, Process *process) {
    process->state = READY;
    process->ready_since = sim->time;
    process->ready_sequence = sim->event_sequence++;
    sim->ready++;
    size_t slot = (size_t)(process - sim->processes);
    switch (sim->algorithm) {
        case FCFS: queue_push(&sim->queue, &sim->queue_nodes[slot], process); break;
        case SJF: heap_insert(&sim->shortest, (HeapItem){process->remaining, process->ready_sequence, process}); break;
        case RR: circular_push(&sim->circular, process); break;
        case CFS: rb_insert(&sim->tree, &sim->nodes[slot], process); break;
        case MLFQ: circular_push(&sim->levels[process->level], process); break;
        case PRIORITY:
        case ALGORITHM_COUNT: break;
    }
}

static Process *ready_pop(Simulation *sim) {
    if (!sim->ready) return NULL;
    sim->ready--;
    HeapItem item;
    RBNode *node;
    switch (sim->algorithm) {
        case FCFS: return queue_pop(&sim->queue);
        case SJF: return heap_extract(&sim->shortest, &item) ? item.process : NULL;
        case RR: return circular_pop(&sim->circular);
        case CFS:
            node = rb_min(&sim->tree);
            if (!node) return NULL;
            Process *process = node->process;
            rb_delete(&sim->tree, node);
            return process;
        case PRIORITY: {
            Process *best = NULL;
            for (int i = 0; i < sim->total; i++) {
                Process *candidate = &sim->processes[i];
                if (candidate->state == READY && (!best || priority_before(sim,candidate,best)))
                    best = candidate;
            }
            return best;
        }
        case MLFQ:
            for (int level = 0; level < MLFQ_LEVELS; level++)
                if (sim->levels[level].size) return circular_pop(&sim->levels[level]);
            return NULL;
        case ALGORITHM_COUNT: return NULL;
    }
    return NULL;
}

static void schedule_event(Simulation *sim, Process *process, int timestamp) {
    heap_insert(&sim->future, (HeapItem){timestamp, sim->event_sequence++, process});
}

static void admit_due(Simulation *sim) {
    const HeapItem *next;
    while ((next = heap_peek(&sim->future)) && next->key <= sim->time) {
        HeapItem item;
        heap_extract(&sim->future, &item);
        Process *process = item.process;
        if (process->vruntime < sim->min_vruntime) process->vruntime = sim->min_vruntime;
        ready_push(sim, process);
    }
}

static void begin_trace(Simulation *sim) {
    if (sim->trace && sim->algorithm == CFS) {
        sim->trace_pending = true;
        sim->trace_before = (TreeFrame){.event="BEFORE"};
        sim_tree_frame(&sim->tree, &sim->trace_before);
    }
}

static void end_trace(Simulation *sim) {
    /* Keep the latest useful trace through ticks with no tree mutations. */
    if (sim->trace && sim->algorithm == CFS && !sim->trace_pending && sim->frame_count > 1) {
        if (sim->frame_count == MAX_FRAMES) sim->frame_count--;
        observe_tree(&sim->tree, "AFTER", 0, sim);
    }
    sim->trace_pending = false;
}

void sim_init(Simulation *sim) {
    memset(sim, 0, sizeof *sim);
    sim->algorithm = CFS;
    sim->quantum = 3;
    sim->trace = true;
    rb_init(&sim->tree, observe_tree, sim);
}

bool sim_valid_process(const Process *p) {
    return p && p->pid > 0 && p->pid <= 999999 && p->name[0] &&
           p->arrival >= 0 && p->arrival <= MAX_INPUT_TIME &&
           p->burst > 0 && p->burst <= MAX_BURST &&
           p->priority >= -20 && p->priority <= 19 && p->weight >= 1 && p->weight <= 10000 &&
           ((p->block_at == 0 && p->io_time == 0) ||
            (p->block_at > 0 && p->block_at < p->burst && p->io_time > 0 && p->io_time <= MAX_INPUT_TIME));
}

bool sim_add(Simulation *sim, Process process) {
    if (sim->status != INITIAL || sim->total == MAX_PROCESSES || !sim_valid_process(&process)) return false;
    int slot = 0;
    while (sim->processes[slot].pid) slot++;
    Process *stored = &sim->processes[slot];
    process.state = NEW;
    process.remaining = process.burst;
    process.first_run = process.completion = -1;
    process.vruntime = 0;
    process.dispatches = 0;
    process.level = 0;
    *stored = process;
    if (!hash_insert(&sim->registry, stored)) {
        *stored = (Process){0};
        return false;
    }
    sim->total++;
    begin_trace(sim);
    schedule_event(sim, stored, stored->arrival);
    admit_due(sim);
    end_trace(sim);
    return true;
}

void sim_reset(Simulation *sim, Algorithm algorithm, int quantum) {
    sim->algorithm = algorithm;
    sim->quantum = quantum;
    sim->status = INITIAL;
    sim->time = sim->completed = sim->ready = sim->busy = sim->switches = sim->last_pid = 0;
    sim->timeline_count = sim->event_sequence = sim->slice_left = sim->slice_elapsed = 0;
    sim->switch_left = sim->overhead = 0;
    sim->next_boost = MLFQ_BOOST;
    sim->demotions = sim->boosts = sim->mlfq_preemptions = 0;
    sim->segment_open = false;
    for (int level = 0; level < MLFQ_LEVELS; level++) sim->levels[level] = (CircularQueue){0};
    sim->min_vruntime = 0;
    sim->running = NULL;
    sim->future = sim->shortest = (MinHeap){0};
    sim->queue = (Queue){0};
    sim->circular = (CircularQueue){0};
    sim->frame_count = 0;
    rb_init(&sim->tree, observe_tree, sim);
    begin_trace(sim);
    for (int i = 0; i < MAX_PROCESSES; i++) {
        Process *process = &sim->processes[i];
        if (!process->pid) continue;
        process->remaining = process->burst;
        process->dispatches = 0;
        process->level = 0;
        process->vruntime = 0;
        process->state = NEW;
        process->first_run = process->completion = -1;
        schedule_event(sim, process, process->arrival);
    }
    admit_due(sim);
    end_trace(sim);
}

bool sim_replace(Simulation *sim, int old_pid, Process process) {
    if (!sim_valid_process(&process)) return false;
    Process *stored = hash_search(&sim->registry,old_pid);
    if (!stored) return false;
    if (old_pid != process.pid) {
        if (hash_search(&sim->registry,process.pid)) return false;
        hash_delete(&sim->registry,old_pid);
        *stored = process;
        hash_insert(&sim->registry,stored);
    } else {
        process.hash_next = stored->hash_next;
        *stored = process;
    }
    sim_reset(sim,sim->algorithm,sim->quantum);
    return true;
}

bool sim_remove(Simulation *sim, int pid) {
    if (sim->status != INITIAL) return false;
    Process *process = hash_search(&sim->registry, pid);
    if (!process) return false;
    hash_delete(&sim->registry, pid);
    /* Compact the workload order while preserving hash links and slot identity.
       Deleting directly from a ready structure is unnecessary before execution. */
    *process = (Process){0};
    for (int slot = (int)(process - sim->processes); slot < sim->total - 1; slot++) {
        Process *next = &sim->processes[slot+1];
        hash_delete(&sim->registry, next->pid);
        sim->processes[slot] = *next;
        *next = (Process){0};
        hash_insert(&sim->registry, &sim->processes[slot]);
    }
    sim->total--;
    sim_reset(sim, sim->algorithm, sim->quantum);
    return true;
}

static void append_segment(Simulation *sim, int pid, int end, bool overhead) {
    sim->timeline[sim->timeline_count++] = (Segment){pid, sim->time, end, overhead};
}

static void advance_floor(Simulation *sim, const Process *process) {
    RBNode *minimum = rb_min(&sim->tree);
    int64_t candidate = process->vruntime;
    if (minimum && minimum->process->vruntime < candidate) candidate = minimum->process->vruntime;
    if (candidate > sim->min_vruntime) sim->min_vruntime = candidate;
}

int sim_slice(const Simulation *sim, const Process *process) {
    switch (sim->algorithm) {
        case RR: case CFS: return sim->quantum;
        case MLFQ: return sim->quantum << process->level;
        default: return process->remaining;
    }
}

static bool mlfq_higher_ready(const Simulation *sim, int level) {
    for (int above = 0; above < level; above++) if (sim->levels[above].size) return true;
    return false;
}

/* MLFQ rule 5: periodically move every process back to the top queue so that
   demoted CPU-bound work cannot starve and changed behaviour is re-learned. */
static void mlfq_boost(Simulation *sim) {
    if (sim->algorithm != MLFQ || sim->time < sim->next_boost) return;
    while (sim->next_boost <= sim->time) sim->next_boost += MLFQ_BOOST;
    for (int level = 1; level < MLFQ_LEVELS; level++) {
        Process *process;
        while ((process = circular_pop(&sim->levels[level]))) circular_push(&sim->levels[0], process);
    }
    for (int i = 0; i < sim->total; i++) sim->processes[i].level = 0;
    sim->boosts++;
}

void sim_step(Simulation *sim) {
    if (!sim->total || sim->status == DONE) return;
    if (sim->status == INITIAL) sim->status = PAUSED;
    begin_trace(sim);
    if (!sim->running && !sim->ready) {
        const HeapItem *event = heap_peek(&sim->future);
        if (event) {
            if (event->key > sim->time) append_segment(sim, 0, event->key, false);
            sim->time = event->key;
            sim->last_pid = 0;
            sim->segment_open = false;
            admit_due(sim);
            mlfq_boost(sim);
        }
        end_trace(sim);
        return;
    }

    if (!sim->running) {
        Process *process = ready_pop(sim);
        sim->running = process;
        process->state = RUNNING;
        process->dispatches++;
        bool switched = sim->last_pid && sim->last_pid != process->pid;
        if (switched) sim->switches++;
        sim->last_pid = process->pid;
        sim->slice_elapsed = 0;
        sim->slice_left = sim_slice(sim, process);
        sim->segment_open = false;
        /* Dispatch latency: saving and restoring contexts costs CPU time but runs no work. */
        if (switched) sim->switch_left = sim->switch_cost;
    }

    Process *process = sim->running;
    if (sim->switch_left) {
        if (!sim->segment_open) { append_segment(sim, process->pid, sim->time, true); sim->segment_open = true; }
        sim->time++;
        sim->overhead++;
        sim->switch_left--;
        sim->timeline[sim->timeline_count-1].end = sim->time;
        if (!sim->switch_left) sim->segment_open = false;
        admit_due(sim);
        mlfq_boost(sim);
        end_trace(sim);
        return;
    }
    if (!sim->segment_open) { append_segment(sim, process->pid, sim->time, false); sim->segment_open = true; }
    if (process->first_run < 0) process->first_run = sim->time;
    sim->time++;
    sim->busy++;
    sim->slice_left--;
    sim->timeline[sim->timeline_count-1].end = sim->time;
    process->remaining--;

    if (sim->algorithm == CFS) {
        int64_t factor = (int64_t)1024 * VR_SCALE;
        int elapsed = sim->slice_elapsed++;
        process->vruntime += (elapsed+1)*factor/process->weight - elapsed*factor/process->weight;
        advance_floor(sim, process);
    }

    /* Arrivals and wake-ups at a slice boundary precede RR reinsertion. */
    admit_due(sim);
    if (!process->remaining) {
        process->state = COMPLETED;
        process->completion = sim->time;
        sim->completed++;
        sim->running = NULL;
    } else if (process->burst - process->remaining == process->block_at) {
        process->state = BLOCKED;
        schedule_event(sim, process, sim->time + process->io_time);
        sim->running = NULL;
    } else if (!sim->slice_left) {
        /* MLFQ rule 4: using a whole slice marks the process CPU-bound, so it drops a level. */
        if (sim->algorithm == MLFQ && process->level < MLFQ_LEVELS - 1) { process->level++; sim->demotions++; }
        ready_push(sim, process);
        sim->running = NULL;
    } else if (sim->algorithm == MLFQ && mlfq_higher_ready(sim, process->level)) {
        /* MLFQ rule 1: work in a higher queue preempts; the process keeps its level. */
        sim->mlfq_preemptions++;
        ready_push(sim, process);
        sim->running = NULL;
    }
    if (!sim->running) sim->segment_open = false;
    mlfq_boost(sim);
    if (sim->completed == sim->total) sim->status = DONE;
    end_trace(sim);
}

static int queue_position(const Simulation *sim, const Process *process) {
    if (sim->algorithm == FCFS) {
        int position = 0;
        for (const QueueNode *node = sim->queue.front; node; node = node->next, position++)
            if (node->process == process) return position;
    } else if (sim->algorithm == RR || sim->algorithm == MLFQ) {
        const CircularQueue *queue = sim->algorithm == RR ? &sim->circular : &sim->levels[process->level];
        for (int i = 0; i < queue->size; i++)
            if (queue->items[(queue->front + i) % MAX_PROCESSES] == process) return i;
    }
    return 0;
}

int sim_rank_ready(const Simulation *sim, RankEntry out[MAX_PROCESSES]) {
    int count = 0;
    for (int i = 0; i < sim->total; i++) {
        const Process *p = &sim->processes[i];
        if (p->state != READY) continue;
        int position = queue_position(sim, p);
        RankEntry entry = {p, 0, 0};
        switch (sim->algorithm) {
            case FCFS: case RR: entry.key = position; break;
            case MLFQ: entry.key = p->level; entry.tie = position; break;
            case SJF: entry.key = p->remaining; entry.tie = p->ready_sequence; break;
            case CFS: entry.key = (double)p->vruntime / VR_SCALE; entry.tie = p->pid; break;
            case PRIORITY: entry.key = sim_effective_priority(sim, p); entry.tie = p->ready_sequence; break;
            case ALGORITHM_COUNT: break;
        }
        int slot = count++;
        while (slot > 0 && (entry.key < out[slot-1].key ||
               (entry.key == out[slot-1].key && entry.tie < out[slot-1].tie))) {
            out[slot] = out[slot-1];
            slot--;
        }
        out[slot] = entry;
    }
    return count;
}

void sim_replay(Simulation *copy, const Simulation *live, int until) {
    sim_replay_as(copy, live, live->algorithm, until);
}

void sim_replay_as(Simulation *copy, const Simulation *live, Algorithm algorithm, int until) {
    sim_init(copy);
    copy->trace = false;
    copy->switch_cost = live->switch_cost;
    sim_reset(copy, algorithm, live->quantum);
    for (int i = 0; i < live->total; i++) sim_add(copy, live->processes[i]);
    while (copy->total && copy->status != DONE && copy->time < until) sim_step(copy);
}

int sim_next_dispatch(const Simulation *live, int *at) {
    Simulation *copy = malloc(sizeof *copy);
    *at = -1;
    if (!copy) return -1;
    sim_replay(copy, live, live->time);
    int pid = 0;
    while (!pid && copy->total && copy->status != DONE) {
        int before[MAX_PROCESSES], time = copy->time;
        for (int i = 0; i < copy->total; i++) before[i] = copy->processes[i].dispatches;
        sim_step(copy);
        for (int i = 0; i < copy->total; i++)
            if (copy->processes[i].dispatches != before[i]) { pid = copy->processes[i].pid; *at = time; }
    }
    free(copy);
    return pid;
}
