#include "hashtable.h"
#include "minheap.h"
#include "queue.h"
#include <assert.h>

void test_collections(void) {
    Process first = {.pid=1}, second = {.pid=18}, third = {.pid=35};
    HashTable table = {0};
    assert(!hash_search(&table, 1));
    assert(hash_insert(&table, &first) && hash_insert(&table, &second) && hash_insert(&table, &third));
    assert(!hash_insert(&table, &first) && table.collisions == 2);
    assert(hash_delete(&table, 18) && !hash_delete(&table, 18));
    assert(hash_search(&table, 1) == &first && hash_search(&table, 35) == &third);

    MinHeap heap = {0};
    HeapItem item;
    assert(!heap_peek(&heap) && !heap_extract(&heap, &item));
    assert(heap_insert(&heap, (HeapItem){9, 0, &first}));
    assert(heap_insert(&heap, (HeapItem){2, 1, &second}));
    assert(heap_insert(&heap, (HeapItem){2, 0, &third}));
    assert(heap_extract(&heap, &item) && item.process == &third);
    assert(heap_extract(&heap, &item) && item.process == &second);
    assert(heap_extract(&heap, &item) && item.process == &first);

    Queue queue = {0};
    QueueNode one, two;
    assert(!queue_pop(&queue));
    queue_push(&queue, &one, &first);
    queue_push(&queue, &two, &second);
    assert(queue_peek(&queue) == &first);
    assert(queue_pop(&queue) == &first && queue_pop(&queue) == &second && !queue_pop(&queue));

    CircularQueue circular = {0};
    assert(!circular_pop(&circular));
    for (int i = 0; i < MAX_PROCESSES+5; i++) {
        assert(circular_push(&circular, &first) && circular_push(&circular, &second));
        assert(circular_pop(&circular) == &first && circular_pop(&circular) == &second);
    }
}
