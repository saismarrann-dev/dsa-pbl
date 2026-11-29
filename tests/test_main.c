#include <stdio.h>
void test_tree(void);
void test_collections(void);
#ifdef TEST_SCHEDULER
void test_scheduler(void);
void test_extensions(void);
#endif

int main(void) {
    test_tree();
    test_collections();
    puts("PASS: Red-Black Tree, heap, hash table, queue, circular queue");
#ifdef TEST_SCHEDULER
    test_scheduler();
    puts("PASS: six schedulers, arrivals, idle, blocking, weights and metrics");
    test_extensions();
    puts("PASS: MLFQ, context-switch cost, ranking, prediction, multicore");
#endif
}
