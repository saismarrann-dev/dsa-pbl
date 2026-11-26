#include "queue.h"
#include <stddef.h>

void queue_push(Queue *queue, QueueNode *node, Process *process) {
    if (!queue || !node || !process) return;
    *node = (QueueNode){process, NULL};
    if (queue->rear) queue->rear->next = node;
    else queue->front = node;
    queue->rear = node;
    queue->inserts++;
}

Process *queue_peek(const Queue *queue) {
    return queue && queue->front ? queue->front->process : NULL;
}

Process *queue_pop(Queue *queue) {
    Process *process = queue_peek(queue);
    if (!process) return NULL;
    queue->front = queue->front->next;
    if (!queue->front) queue->rear = NULL;
    queue->extracts++;
    return process;
}

bool circular_push(CircularQueue *queue, Process *process) {
    if (!queue || !process || queue->size == MAX_PROCESSES) return false;
    queue->items[(queue->front + queue->size) % MAX_PROCESSES] = process;
    queue->size++;
    queue->inserts++;
    return true;
}

Process *circular_pop(CircularQueue *queue) {
    if (!queue || !queue->size) return NULL;
    Process *process = queue->items[queue->front];
    queue->front = (queue->front + 1) % MAX_PROCESSES;
    queue->size--;
    queue->extracts++;
    return process;
}
