#include "rbtree.h"
#include <assert.h>
#include <string.h>

static bool left, right, recolored;

static void observe(const RBTree *tree, const char *event, int pivot, void *context) {
    (void)tree; (void)pivot; (void)context;
    left |= strcmp(event, "LEFT_ROTATION") == 0;
    right |= strcmp(event, "RIGHT_ROTATION") == 0;
    recolored |= strstr(event, "RECOLORING") != NULL;
}

void test_tree(void) {
    RBTree tree;
    Process processes[32];
    RBNode nodes[32], duplicate;
    rb_init(&tree, observe, NULL);
    assert(!rb_min(&tree) && !rb_search(&tree, 0, 1) && rb_valid(&tree));

    for (int direction = 0; direction < 2; direction++) {
        for (int i = 0; i < 32; i++) {
            processes[i] = (Process){.pid = direction ? 32-i : i+1};
            assert(rb_insert(&tree, &nodes[i], &processes[i]));
            assert(rb_valid(&tree));
        }
        assert(rb_min(&tree)->process->pid == 1);
        assert(rb_height(&tree, tree.root) <= 10);
        assert(!rb_insert(&tree, &duplicate, &processes[3]));
        assert(rb_search(&tree, 0, processes[3].pid) == &nodes[3]);
        for (int i = 0; i < 32; i++) {
            rb_delete(&tree, tree.root);
            assert(rb_valid(&tree));
        }
    }
    assert(left && right && recolored);
    for (int i = 0; i < 3; i++) {
        processes[i] = (Process){.pid = i+1};
        assert(rb_insert(&tree, &nodes[i], &processes[i]));
    }
    assert(nodes[0].red);
    rb_delete(&tree, &nodes[0]);
    assert(rb_valid(&tree));
    assert(!tree.root->red);
    rb_delete(&tree, tree.root);
    assert(rb_valid(&tree));

    /* Mix successful and repeated operations across varied, duplicate keys. */
    rb_init(&tree, NULL, NULL);
    unsigned seed = 41;
    for (int i = 0; i < 32; i++) {
        processes[i] = (Process){.pid = i + 1, .vruntime = i % 7};
        nodes[i] = (RBNode){0};
    }
    for (int i = 0; i < 3000; i++) {
        seed = seed * 1664525u + 1013904223u;
        int index = (int)((seed >> 16) % 32);
        if (nodes[index].process) rb_delete(&tree, &nodes[index]);
        else assert(rb_insert(&tree, &nodes[index], &processes[index]));
        assert(rb_valid(&tree));
    }
}
