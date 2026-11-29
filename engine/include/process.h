#ifndef PROCESS_H
#define PROCESS_H

#include <stdbool.h>
#include <stdint.h>

enum { MAX_PROCESSES = 32, MAX_BURST = 256, MAX_INPUT_TIME = 4096, HASH_BUCKETS = 17 };
typedef enum { NEW, READY, RUNNING, BLOCKED, COMPLETED } ProcessState;

typedef struct Process {
    int pid, arrival, burst, remaining, priority, weight;
    int block_at, io_time;
    int first_run, completion, dispatches;
    int ready_since, ready_sequence;
    int level; /* MLFQ queue level, 0 = highest */
    int64_t vruntime;
    ProcessState state;
    char name[65];
    struct Process *hash_next;
} Process;

const char *process_state_name(ProcessState state);
#endif
