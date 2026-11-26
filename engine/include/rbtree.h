#ifndef RBTREE_H
#define RBTREE_H

#include "process.h"

typedef struct RBNode {
    Process *process;
    bool red;
    struct RBNode *left, *right, *parent;
} RBNode;

typedef struct RBTree RBTree;
typedef void (*RBObserver)(const RBTree *, const char *, int, void *);

struct RBTree {
    RBNode *root;
    RBNode nil;
    RBObserver observe;
    void *context;
    unsigned inserts, deletes, rotations, searches;
};

void rb_init(RBTree *tree, RBObserver observe, void *context);
bool rb_insert(RBTree *tree, RBNode *node, Process *process);
void rb_delete(RBTree *tree, RBNode *node);
RBNode *rb_search(RBTree *tree, int64_t runtime, int pid);
RBNode *rb_min(const RBTree *tree);
int rb_height(const RBTree *tree, const RBNode *node);
bool rb_valid(const RBTree *tree);
#endif
