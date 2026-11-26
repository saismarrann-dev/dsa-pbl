#ifndef MINHEAP_H
#define MINHEAP_H

#include "process.h"

typedef struct { int key, sequence; Process *process; } HeapItem;
typedef struct {
    HeapItem items[MAX_PROCESSES];
    int size;
    unsigned inserts, extracts, comparisons;
} MinHeap;

bool heap_insert(MinHeap *heap, HeapItem item);
const HeapItem *heap_peek(const MinHeap *heap);
bool heap_extract(MinHeap *heap, HeapItem *item);
#endif
