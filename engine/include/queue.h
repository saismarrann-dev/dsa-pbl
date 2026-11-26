#ifndef QUEUE_H
#define QUEUE_H
#include "process.h"

typedef struct QueueNode {
    Process *process;
    struct QueueNode *next;
} QueueNode;
typedef struct {
    QueueNode *front, *rear;
    unsigned inserts, extracts;
} Queue;
typedef struct {
    Process *items[MAX_PROCESSES];
    int front, size;
    unsigned inserts, extracts;
} CircularQueue;

void queue_push(Queue *queue, QueueNode *node, Process *process);
Process *queue_peek(const Queue *queue);
Process *queue_pop(Queue *queue);
bool circular_push(CircularQueue *queue, Process *process);
Process *circular_pop(CircularQueue *queue);
#endif
