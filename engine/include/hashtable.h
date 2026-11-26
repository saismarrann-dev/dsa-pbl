#ifndef HASHTABLE_H
#define HASHTABLE_H
#include "process.h"

typedef struct {
    Process *buckets[HASH_BUCKETS];
    unsigned inserts, searches, deletes, collisions;
} HashTable;

bool hash_insert(HashTable *table, Process *process);
Process *hash_search(HashTable *table, int pid);
bool hash_delete(HashTable *table, int pid);
#endif
