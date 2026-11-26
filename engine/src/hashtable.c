#include "hashtable.h"
#include <stddef.h>

static unsigned bucket(int pid) {
    return (unsigned)pid % HASH_BUCKETS;
}

Process *hash_search(HashTable *table, int pid) {
    if (!table) return NULL;
    table->searches++;
    for (Process *process = table->buckets[bucket(pid)]; process; process = process->hash_next)
        if (process->pid == pid) return process;
    return NULL;
}

bool hash_insert(HashTable *table, Process *process) {
    if (!table || !process || hash_search(table, process->pid)) return false;
    unsigned index = bucket(process->pid);
    if (table->buckets[index]) table->collisions++;
    process->hash_next = table->buckets[index];
    table->buckets[index] = process;
    table->inserts++;
    return true;
}

bool hash_delete(HashTable *table, int pid) {
    if (!table) return false;
    Process **link = &table->buckets[bucket(pid)];
    while (*link && (*link)->pid != pid) link = &(*link)->hash_next;
    if (!*link) return false;
    Process *removed = *link;
    *link = removed->hash_next;
    removed->hash_next = NULL;
    table->deletes++;
    return true;
}
