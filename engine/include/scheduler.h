#ifndef SCHEDULER_H
#define SCHEDULER_H
#include "hashtable.h"
#include "minheap.h"
#include "queue.h"
#include "rbtree.h"

enum { MAX_FRAMES = 100, MAX_SEGMENTS = MAX_PROCESSES * (MAX_BURST + 2) + 1,
       VR_SCALE = 1024, AGING_INTERVAL = 5 };
typedef enum { FCFS, SJF, RR, CFS, PRIORITY, ALGORITHM_COUNT } Algorithm;
typedef enum { INITIAL, ACTIVE, PAUSED, DONE } RunStatus;
typedef struct { int pid, start, end; } Segment;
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
    Algorithm algorithm;
    RunStatus status;
    int time, quantum, total, ready, completed, busy, switches, last_pid, event_sequence;
    int slice_left, slice_elapsed;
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
    int switches, completed;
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
#endif
