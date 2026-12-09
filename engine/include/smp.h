#ifndef SMP_H
#define SMP_H
#include "process.h"

/* A symmetric multiprocessor model: each core owns a Round Robin run queue.
   Arrivals go to the least-loaded core, wake-ups prefer their previous core
   (cache affinity), a periodic balancer migrates work from the busiest to the
   idlest queue, and an idle core may steal from the longest queue.
   Each simulated core runs on its own POSIX thread (see smp.c). */
enum { MAX_CORES = 4, SMP_MAX_TIME = 20000, SMP_MAX_EVENTS = 4096, SMP_MAX_SAMPLES = 4096,
       SMP_MAX_SEGMENTS = MAX_PROCESSES * (MAX_BURST + 2) + 1 };
typedef enum { SMP_PLACE, SMP_DISPATCH, SMP_PREEMPT, SMP_BLOCK, SMP_WAKE, SMP_COMPLETE,
               SMP_MIGRATE, SMP_STEAL, SMP_EVENT_KINDS } SmpEventKind;

typedef struct { int time, pid, kind, from, to; } SmpEvent;
typedef struct { int pid, start, end; } SmpSegment;
typedef struct { int time, lengths[MAX_CORES]; } SmpSample;
typedef struct {
    int pid, arrival, burst, block_at, io_time;
    int remaining, state, wake_at, first_run, completion, migrations, last_core;
    unsigned cores_used; /* bit mask of cores the task ran on */
} SmpTask;
typedef struct { int items[MAX_PROCESSES]; int front, size; } SmpQueue;

typedef struct {
    int cores, quantum, balance;
    bool steal, truncated;
    int time, task_count, completed;
    SmpTask tasks[MAX_PROCESSES];
    SmpQueue queues[MAX_CORES];
    int running[MAX_CORES], slice[MAX_CORES], busy[MAX_CORES];
    bool open[MAX_CORES];
    SmpSegment segments[MAX_CORES][SMP_MAX_SEGMENTS];
    int segment_count[MAX_CORES];
    SmpEvent events[SMP_MAX_EVENTS];
    int event_count;
    SmpSample samples[SMP_MAX_SAMPLES];
    int sample_count;
    int migrations, steals, balances;
    int threads; /* core threads that ran the simulation (0: none ran, or they could not be created) */
} SmpRun;

extern const char *const smp_event_names[];
void smp_run(SmpRun *run, const Process *processes, int count, int cores, int quantum, int balance, bool steal);
int smp_load(const SmpRun *run, int core);
int smp_host_cpus(void);
#endif
