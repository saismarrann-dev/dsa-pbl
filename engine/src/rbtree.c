#include "rbtree.h"
#include <stddef.h>

static int compare(int64_t runtime, int pid, const Process *other) {
    if (runtime != other->vruntime) return runtime < other->vruntime ? -1 : 1;
    return (pid > other->pid) - (pid < other->pid);
}

void rb_init(RBTree *tree, RBObserver observe, void *context) {
    *tree = (RBTree){.observe = observe, .context = context};
    tree->root = &tree->nil;
    tree->nil.left = tree->nil.right = tree->nil.parent = &tree->nil;
}

static void emit(RBTree *tree, const char *type, const RBNode *pivot) {
    if (tree->observe) tree->observe(tree, type, pivot->process ? pivot->process->pid : 0, tree->context);
}

RBNode *rb_search(RBTree *tree, int64_t runtime, int pid) {
    tree->searches++;
    RBNode *node = tree->root;
    while (node != &tree->nil) {
        int order = compare(runtime, pid, node->process);
        if (!order) return node;
        node = order < 0 ? node->left : node->right;
    }
    return NULL;
}

static RBNode *minimum(const RBTree *tree, RBNode *node) {
    while (node->left != &tree->nil) node = node->left;
    return node;
}

RBNode *rb_min(const RBTree *tree) {
    return tree->root == &tree->nil ? NULL : minimum(tree, tree->root);
}

static RBNode *child(RBNode *node, bool right) {
    return right ? node->right : node->left;
}

static void set_child(RBNode *node, bool right, RBNode *value) {
    if (right) node->right = value;
    else node->left = value;
}

static void replace(RBTree *tree, RBNode *node, RBNode *replacement) {
    if (node->parent == &tree->nil) tree->root = replacement;
    else set_child(node->parent, node == node->parent->right, replacement);
    replacement->parent = node->parent;
}

/* A left rotation promotes the right child. The right rotation is its mirror. */
static void rotate(RBTree *tree, RBNode *node, bool left) {
    RBNode *promoted = child(node, left);
    RBNode *middle = child(promoted, !left);
    set_child(node, left, middle);
    if (middle != &tree->nil) middle->parent = node;
    replace(tree, node, promoted);
    set_child(promoted, !left, node);
    node->parent = promoted;
    tree->rotations++;
    emit(tree, left ? "LEFT_ROTATION" : "RIGHT_ROTATION", node);
}

static void fix_insert(RBTree *tree, RBNode *node) {
    while (node->parent->red) {
        RBNode *parent = node->parent;
        RBNode *grand = parent->parent;
        bool parent_right = parent == grand->right;
        RBNode *uncle = child(grand, !parent_right);
        emit(tree, "RED_RED_VIOLATION", node);
        if (uncle->red) {
            parent->red = uncle->red = false;
            grand->red = true;
            emit(tree, "UNCLE_RECOLORING", grand);
            node = grand;
        } else {
            if (node == child(parent, !parent_right)) {
                node = parent;
                rotate(tree, node, !parent_right);
                parent = node->parent;
            }
            parent->red = false;
            grand->red = true;
            emit(tree, "RECOLORING", grand);
            rotate(tree, grand, parent_right);
        }
    }
    if (tree->root->red) {
        tree->root->red = false;
        emit(tree, "ROOT_RECOLORING", tree->root);
    }
}

bool rb_insert(RBTree *tree, RBNode *node, Process *process) {
    if (!tree || !node || !process) return false;
    RBNode *parent = &tree->nil;
    RBNode *cursor = tree->root;
    int order = 0;
    while (cursor != &tree->nil) {
        parent = cursor;
        order = compare(process->vruntime, process->pid, cursor->process);
        if (!order) return false;
        cursor = child(cursor, order > 0);
    }
    *node = (RBNode){process, true, &tree->nil, &tree->nil, parent};
    if (parent == &tree->nil) tree->root = node;
    else set_child(parent, order > 0, node);
    tree->inserts++;
    emit(tree, "INSERTION", node);
    fix_insert(tree, node);
    return true;
}

/* A removed black node leaves a black-height deficit. Transfer the
   deficit upward through a black sibling, or resolve it by rotation. */
static void fix_delete(RBTree *tree, RBNode *node) {
    while (node != tree->root && !node->red) {
        RBNode *parent = node->parent;
        bool left = node == parent->left;
        RBNode *sibling = child(parent, left);
        if (sibling->red) {
            sibling->red = false;
            parent->red = true;
            emit(tree, "RECOLORING", sibling);
            rotate(tree, parent, left);
            sibling = child(parent, left);
        }
        if (!sibling->left->red && !sibling->right->red) {
            sibling->red = true;
            emit(tree, "RECOLORING", sibling);
            node = parent;
        } else {
            if (!child(sibling, left)->red) {
                child(sibling, !left)->red = false;
                sibling->red = true;
                emit(tree, "RECOLORING", sibling);
                rotate(tree, sibling, !left);
                sibling = child(parent, left);
            }
            sibling->red = parent->red;
            parent->red = false;
            child(sibling, left)->red = false;
            emit(tree, "RECOLORING", sibling);
            rotate(tree, parent, left);
            node = tree->root;
        }
    }
    if (node->red) {
        node->red = false;
        emit(tree, node == tree->root ? "ROOT_RECOLORING" : "RECOLORING", node);
    }
}

void rb_delete(RBTree *tree, RBNode *node) {
    if (!tree || !node || node == &tree->nil || !node->process) return;
    RBNode *successor = node;
    RBNode *replacement;
    bool removed_red = node->red;
    if (node->left == &tree->nil || node->right == &tree->nil) {
        replacement = node->left == &tree->nil ? node->right : node->left;
        replace(tree, node, replacement);
    } else {
        successor = minimum(tree, node->right);
        removed_red = successor->red;
        replacement = successor->right;
        if (successor->parent == node) replacement->parent = successor;
        else {
            replace(tree, successor, replacement);
            successor->right = node->right;
            successor->right->parent = successor;
        }
        replace(tree, node, successor);
        successor->left = node->left;
        successor->left->parent = successor;
        successor->red = node->red;
    }
    tree->deletes++;
    emit(tree, "DELETION", node);
    if (!removed_red) fix_delete(tree, replacement);
    tree->nil.parent = &tree->nil;
    node->process = NULL;
}

int rb_height(const RBTree *tree, const RBNode *node) {
    if (!tree || !node || node == &tree->nil) return 0;
    int left = rb_height(tree, node->left);
    int right = rb_height(tree, node->right);
    return 1 + (left > right ? left : right);
}

static int black_height(const RBTree *tree, const RBNode *node, const RBNode *parent,
                        const Process *lower, const Process *upper) {
    if (node == &tree->nil) return 1;
    const Process *process = node->process;
    if (node->parent != parent || !process ||
        (lower && compare(process->vruntime, process->pid, lower) <= 0) ||
        (upper && compare(process->vruntime, process->pid, upper) >= 0) ||
        (node->red && (node->left->red || node->right->red))) return -1;
    int left = black_height(tree, node->left, node, lower, process);
    int right = black_height(tree, node->right, node, process, upper);
    return left < 0 || left != right ? -1 : left + !node->red;
}

bool rb_valid(const RBTree *tree) {
    return tree && !tree->nil.red && !tree->root->red &&
           black_height(tree, tree->root, &tree->nil, NULL, NULL) > 0;
}
