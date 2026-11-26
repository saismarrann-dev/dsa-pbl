#include "minheap.h"
#include <stddef.h>

static bool before(MinHeap *heap, HeapItem first, HeapItem second) {
    heap->comparisons++;
    if (first.key != second.key) return first.key < second.key;
    if (first.sequence != second.sequence) return first.sequence < second.sequence;
    return first.process->pid < second.process->pid;
}

bool heap_insert(MinHeap *heap, HeapItem item) {
    if (!heap || !item.process || heap->size == MAX_PROCESSES) return false;
    int index = heap->size++;
    while (index > 0) {
        int parent = (index - 1) / 2;
        if (!before(heap, item, heap->items[parent])) break;
        heap->items[index] = heap->items[parent];
        index = parent;
    }
    heap->items[index] = item;
    heap->inserts++;
    return true;
}

const HeapItem *heap_peek(const MinHeap *heap) {
    return heap && heap->size ? &heap->items[0] : NULL;
}

bool heap_extract(MinHeap *heap, HeapItem *item) {
    if (!heap || !item || !heap->size) return false;
    *item = heap->items[0];
    HeapItem last = heap->items[--heap->size];
    int index = 0;
    for (int left = 1; left < heap->size; left = index * 2 + 1) {
        int right = left + 1;
        int smaller = right < heap->size && before(heap, heap->items[right], heap->items[left]) ? right : left;
        if (!before(heap, heap->items[smaller], last)) break;
        heap->items[index] = heap->items[smaller];
        index = smaller;
    }
    heap->items[index] = last;
    heap->extracts++;
    return true;
}
