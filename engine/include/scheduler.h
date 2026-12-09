#ifndef SCHEDULER_H
#define SCHEDULER_H
#include "hashtable.h"
#include "minheap.h"
#include "queue.h"
#include "rbtree.h"

enum { MAX_FRAMES = 100, MAX_SEGMENTS = 2 * MAX_PROCESSES * (MAX_BURST + 2) + 1,
       VR_SCALE = 1024, AGING_INTERVAL = 5, MLFQ_LEVELS = 3, MLFQ_BOOST = 40, MAX_SWITCH_COST = 8 };
typedef enum { FCFS, SJF, RR, CFS, PRIORITY, MLFQ, ALGORITHM_COUNT } Algorithm;
typedef enum { INITIAL, ACTIVE, PAUSED, DONE } RunStatus;
/* pid 0 = idle. overhead marks context-switch time spent loading `pid`. */
typedef struct { int pid, start, end; bool overhead; } Segment;
typedef struct {
    int pid, left, right;
    int64_t vruntime;
    bool red;
} NodeView;
typedef struct {
    const char *event;
    int pivot, root, minimum, count;
    NodeView nodes[MAX_PROCESSES];
} TreeFrame;

typedef struct {
    Process processes[MAX_PROCESSES];
    RBNode nodes[MAX_PROCESSES];
    QueueNode queue_nodes[MAX_PROCESSES];
    HashTable registry;
    RBTree tree;
    MinHeap future, shortest;
    Queue queue;
    CircularQueue circular;
    CircularQueue levels[MLFQ_LEVELS];
    Algorithm algorithm;
    RunStatus status;
    int time, quantum, total, ready, completed, busy, switches, last_pid, event_sequence;
    int slice_left, slice_elapsed;
    int switch_cost, switch_left, overhead, next_boost;
    unsigned demotions, boosts, mlfq_preemptions;
    bool segment_open;
    int64_t min_vruntime;
    Process *running;
    Segment timeline[MAX_SEGMENTS];
    int timeline_count;
    TreeFrame frames[MAX_FRAMES];
    TreeFrame trace_before;
    int frame_count;
    bool trace_pending;
    bool trace;
} Simulation;

typedef struct {
    double waiting, turnaround, response, utilization, throughput, fairness;
    int switches, completed, overhead;
} Metrics;

extern const char *const algorithm_names[];
extern const char *const status_names[];

void sim_init(Simulation *simulation);
bool sim_valid_process(const Process *process);
bool sim_add(Simulation *simulation, Process process);
bool sim_replace(Simulation *simulation, int old_pid, Process process);
int sim_priority_rank(const Simulation *simulation, const Process *ranked[MAX_PROCESSES]);
int sim_effective_priority(const Simulation *simulation, const Process *process);
bool sim_remove(Simulation *simulation, int pid);
void sim_reset(Simulation *simulation, Algorithm algorithm, int quantum);
void sim_step(Simulation *simulation);
void sim_tree_frame(const RBTree *tree, TreeFrame *frame);
Metrics sim_metrics(const Simulation *simulation);
double sim_share(const Simulation *simulation, const Process *process);
int sim_slice(const Simulation *simulation, const Process *process);

/* The ready set ordered exactly as the active policy's structure would dispatch it. */
typedef struct {
    const Process *process;
    double key;      /* the policy's selection key */
    int tie;         /* secondary key used to break equal keys */
} RankEntry;
int sim_rank_ready(const Simulation *simulation, RankEntry out[MAX_PROCESSES]);
/* Runs a copy forward until the next dispatch. Returns its PID (0 if none) and time. */
void sim_replay(Simulation *copy, const Simulation *live, int until);
/* Same workload and settings as live, scheduled by a different policy. */
void sim_replay_as(Simulation *copy, const Simulation *live, Algorithm algorithm, int until);
int sim_next_dispatch(const Simulation *simulation, int *at);
#endif
