#include "json_protocol.h"
#include "smp.h"
#include <ctype.h>
#include <errno.h>
#include <limits.h>
#include <stdlib.h>
#include <string.h>

enum { FIELD_COUNT = 20, JSON_TEXT = 256, LINE_LENGTH = 4096 };
typedef enum { JSON_STRING, JSON_INTEGER, JSON_OTHER } ValueType;
typedef struct {
    char key[32], text[JSON_TEXT];
    ValueType type;
    int integer;
} Field;
typedef struct { Field fields[FIELD_COUNT]; int count; } Object;

static void space(const char **cursor) {
    while (**cursor == ' ' || **cursor == '\t' || **cursor == '\r' || **cursor == '\n') (*cursor)++;
}

static int hex4(const char **cursor) {
    int codepoint = 0;
    for (int i = 0; i < 4; i++) {
        int ch = (unsigned char)**cursor;
        if (ch >= '0' && ch <= '9') ch -= '0';
        else if (ch >= 'a' && ch <= 'f') ch = ch - 'a' + 10;
        else if (ch >= 'A' && ch <= 'F') ch = ch - 'A' + 10;
        else return -1;
        (*cursor)++;
        codepoint = codepoint * 16 + ch;
    }
    return codepoint;
}

static int utf8(char out[4], int code) {
    if (code <= 0x7f) { out[0] = (char)code; return 1; }
    if (code <= 0x7ff) {
        out[0] = (char)(0xc0 | (code >> 6));
        out[1] = (char)(0x80 | (code & 63));
        return 2;
    }
    if (code <= 0xffff) {
        out[0] = (char)(0xe0 | (code >> 12));
        out[1] = (char)(0x80 | ((code >> 6) & 63));
        out[2] = (char)(0x80 | (code & 63));
        return 3;
    }
    out[0] = (char)(0xf0 | (code >> 18));
    out[1] = (char)(0x80 | ((code >> 12) & 63));
    out[2] = (char)(0x80 | ((code >> 6) & 63));
    out[3] = (char)(0x80 | (code & 63));
    return 4;
}

static bool string(const char **cursor, char *out, size_t capacity) {
    if (**cursor != '"') return false;
    (*cursor)++;
    size_t length = 0;
    while (**cursor != '"') {
        char bytes[4] = {**cursor};
        if ((unsigned char)bytes[0] < 32) return false;
        (*cursor)++;
        int count = 1;
        if (bytes[0] == '\\') {
            const char escape = **cursor;
            if (!escape) return false;
            (*cursor)++;
            switch (escape) {
                case '"': case '\\': case '/': bytes[0] = escape; break;
                case 'b': bytes[0] = '\b'; break;
                case 'f': bytes[0] = '\f'; break;
                case 'n': bytes[0] = '\n'; break;
                case 'r': bytes[0] = '\r'; break;
                case 't': bytes[0] = '\t'; break;
                case 'u': {
                    int code = hex4(cursor);
                    if (code <= 0) return false;
                    if (code >= 0xd800 && code <= 0xdbff) {
                        if ((*cursor)[0] != '\\' || (*cursor)[1] != 'u') return false;
                        *cursor += 2;
                        int low = hex4(cursor);
                        if (low < 0xdc00 || low > 0xdfff) return false;
                        code = 0x10000 + ((code - 0xd800) << 10) + low - 0xdc00;
                    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
                    count = utf8(bytes, code);
                    break;
                }
                default: return false;
            }
        }
        if (length + (size_t)count >= capacity) return false;
        memcpy(out + length, bytes, (size_t)count);
        length += (size_t)count;
    }
    (*cursor)++;
    out[length] = 0;
    return true;
}

static bool value(const char **cursor, Field *field) {
    if (**cursor == '"') {
        field->type = JSON_STRING;
        return string(cursor, field->text, sizeof field->text);
    }
    const char *p = *cursor;
    if (*p == '-') p++;
    if (*p >= '0' && *p <= '9') {
        if (*p++ != '0') while (isdigit((unsigned char)*p)) p++;
        bool integer = true;
        if (*p == '.') {
            integer = false;
            if (!isdigit((unsigned char)*++p)) return false;
            while (isdigit((unsigned char)*p)) p++;
        }
        if (*p == 'e' || *p == 'E') {
            integer = false;
            p++;
            if (*p == '+' || *p == '-') p++;
            if (!isdigit((unsigned char)*p)) return false;
            while (isdigit((unsigned char)*p)) p++;
        }
        field->type = JSON_OTHER;
        if (integer) {
            errno = 0;
            long number = strtol(*cursor, NULL, 10);
            if (!errno && number >= INT_MIN && number <= INT_MAX) {
                field->type = JSON_INTEGER;
                field->integer = (int)number;
            }
        }
        *cursor = p;
        return true;
    }
    static const char *const literals[] = {"true", "false", "null"};
    for (size_t i = 0; i < sizeof literals / sizeof *literals; i++) {
        size_t length = strlen(literals[i]);
        if (strncmp(*cursor, literals[i], length) == 0) {
            field->type = JSON_OTHER;
            *cursor += length;
            return true;
        }
    }
    return false;
}

static const Field *field_get(const Object *object, const char *key) {
    for (int i = 0; i < object->count; i++)
        if (strcmp(object->fields[i].key, key) == 0) return &object->fields[i];
    return NULL;
}

/* The wire schema is a flat JSON object with unique keys and scalar values. */
static bool parse(const char *cursor, Object *object) {
    space(&cursor);
    if (*cursor++ != '{') return false;
    space(&cursor);
    if (*cursor != '}') {
        for (;;) {
            if (object->count == FIELD_COUNT) return false;
            Field *field = &object->fields[object->count];
            if (!string(&cursor, field->key, sizeof field->key) || field_get(object, field->key)) return false;
            space(&cursor);
            if (*cursor++ != ':') return false;
            space(&cursor);
            if (!value(&cursor, field)) return false;
            object->count++;
            space(&cursor);
            if (*cursor != ',') break;
            cursor++;
            space(&cursor);
        }
    }
    if (*cursor++ != '}') return false;
    space(&cursor);
    return *cursor == 0;
}

static const char *get_string(const Object *object, const char *key) {
    const Field *field = field_get(object, key);
    return field && field->type == JSON_STRING ? field->text : "";
}

static int get_int(const Object *object, const char *key, int fallback) {
    const Field *field = field_get(object, key);
    return field ? (field->type == JSON_INTEGER ? field->integer : INT_MIN) : fallback;
}

static void quoted(const char *value) {
    putchar('"');
    for (const unsigned char *p = (const unsigned char *)value; *p; p++) {
        if (*p == '"' || *p == '\\') printf("\\%c", *p);
        else if (*p < 32) printf("\\u%04x", (unsigned)*p);
        else putchar(*p);
    }
    putchar('"');
}

static void error(const char *code, const char *message) {
    printf("{\"ok\":false,\"code\":");
    quoted(code);
    printf(",\"error\":");
    quoted(message);
    puts("}");
}

static void nullable_pid(int pid) {
    if (pid) printf("%d", pid);
    else printf("null");
}

static void metric_json(Metrics m) {
    printf("{\"waiting\":%.6f,\"turnaround\":%.6f,\"response\":%.6f,\"utilization\":%.6f,"
           "\"throughput\":%.6f,\"fairness\":%.6f,\"switches\":%d,\"completed\":%d,\"overhead\":%d}",
           m.waiting,m.turnaround,m.response,m.utilization,m.throughput,m.fairness,m.switches,m.completed,m.overhead);
}

static void tree_json(const TreeFrame *frame) {
    printf("{\"event\":");
    quoted(frame->event ? frame->event : "CURRENT");
    printf(",\"pivot\":");
    nullable_pid(frame->pivot);
    printf(",\"root\":");
    nullable_pid(frame->root);
    printf(",\"minimum\":");
    nullable_pid(frame->minimum);
    printf(",\"nodes\":[");
    for (int i = 0; i < frame->count; i++) {
        const NodeView *p = &frame->nodes[i];
        printf("%s{\"pid\":%d,\"vruntime\":%.6f,\"color\":\"%s\",\"left\":",
               i ? "," : "",p->pid,(double)p->vruntime/VR_SCALE,p->red ? "RED" : "BLACK");
        nullable_pid(p->left);
        printf(",\"right\":");
        nullable_pid(p->right);
        putchar('}');
    }
    printf("]}");
}

static void trees_json(const Simulation *sim) {
    TreeFrame frame = {0};
    sim_tree_frame(&sim->tree, &frame);
    printf("\"tree\":");
    tree_json(&frame);
    printf(",\"treeValid\":%s,\"treeHeight\":%d,\"frames\":[",
           rb_valid(&sim->tree) ? "true" : "false", rb_height(&sim->tree,sim->tree.root));
    for (int i = 0; i < sim->frame_count; i++) {
        if (i) putchar(',');
        tree_json(&sim->frames[i]);
    }
    putchar(']');
}

static void heap_json(const MinHeap *heap, bool events) {
    putchar('[');
    for (int i = 0; i < heap->size; i++) {
        const HeapItem *item = &heap->items[i];
        printf("%s{\"pid\":%d,\"key\":%d", i ? "," : "",item->process->pid,item->key);
        if (events) printf(",\"type\":\"%s\"", item->process->state == BLOCKED ? "WAKE" : "ARRIVAL");
        putchar('}');
    }
    putchar(']');
}

static void queue_json(const Queue *queue) {
    putchar('[');
    for (const QueueNode *node = queue->front; node; node = node->next)
        printf("%s%d", node == queue->front ? "" : ",",node->process->pid);
    putchar(']');
}

static void circular_json(const CircularQueue *queue) {
    printf("{\"front\":%d,\"capacity\":%d,\"items\":[",queue->front,MAX_PROCESSES);
    for (int i = 0; i < queue->size; i++) {
        int slot = (queue->front+i) % MAX_PROCESSES;
        printf("%s{\"slot\":%d,\"pid\":%d}", i ? "," : "",slot,queue->items[slot]->pid);
    }
    printf("]}");
}

static void hash_json(const HashTable *table) {
    putchar('[');
    for (int i = 0; i < HASH_BUCKETS; i++) {
        printf("%s[",i ? "," : "");
        for (const Process *p = table->buckets[i]; p; p = p->hash_next)
            printf("%s%d", p == table->buckets[i] ? "" : ",",p->pid);
        putchar(']');
    }
    putchar(']');
}

static void counters_json(const Simulation *s) {
    printf("{\"tree\":{\"insert\":%u,\"delete\":%u,\"rotate\":%u,\"search\":%u},"
           "\"heap\":{\"insert\":%u,\"extract\":%u,\"compare\":%u},"
           "\"future\":{\"insert\":%u,\"extract\":%u,\"compare\":%u},"
           "\"hash\":{\"insert\":%u,\"search\":%u,\"delete\":%u,\"collision\":%u},"
           "\"queue\":{\"enqueue\":%u,\"dequeue\":%u},"
           "\"circular\":{\"enqueue\":%u,\"dequeue\":%u},"
           "\"mlfq\":{\"demote\":%u,\"boost\":%u,\"preempt\":%u}}",
           s->tree.inserts,s->tree.deletes,s->tree.rotations,s->tree.searches,
           s->shortest.inserts,s->shortest.extracts,s->shortest.comparisons,
           s->future.inserts,s->future.extracts,s->future.comparisons,
           s->registry.inserts,s->registry.searches,s->registry.deletes,s->registry.collisions,
           s->queue.inserts,s->queue.extracts,s->circular.inserts,s->circular.extracts,
           s->demotions,s->boosts,s->mlfq_preemptions);
}

static void mlfq_json(const Simulation *sim) {
    printf("{\"boostInterval\":%d,\"nextBoost\":%d,\"levels\":[",MLFQ_BOOST,sim->next_boost);
    for (int level = 0; level < MLFQ_LEVELS; level++) {
        const CircularQueue *queue = &sim->levels[level];
        printf("%s{\"quantum\":%d,\"items\":[", level ? "," : "",sim->quantum << level);
        for (int i = 0; i < queue->size; i++)
            printf("%s%d", i ? "," : "",queue->items[(queue->front+i) % MAX_PROCESSES]->pid);
        printf("]}");
    }
    printf("]}");
}

static void structures_json(const Simulation *sim) {
    printf(",\"structures\":{\"heap\":");
    heap_json(&sim->shortest,false);
    printf(",\"future\":");
    heap_json(&sim->future,true);
    printf(",\"hash\":");
    hash_json(&sim->registry);
    printf(",\"queue\":");
    queue_json(&sim->queue);
    printf(",\"circular\":");
    circular_json(&sim->circular);
    printf(",\"mlfq\":");
    mlfq_json(sim);
    printf(",\"counts\":");
    counters_json(sim);
    putchar('}');
}

static void process_json(const Simulation *sim, const Process *p) {
    printf("{\"pid\":%d,\"name\":",p->pid);
    quoted(p->name);
    printf(",\"state\":\"%s\",\"arrival\":%d,\"burst\":%d,\"remaining\":%d,\"priority\":%d,"
           "\"weight\":%d,\"vruntime\":%.6f,\"blockAt\":%d,\"ioTime\":%d",
           process_state_name(p->state),p->arrival,p->burst,p->remaining,p->priority,p->weight,
           (double)p->vruntime/VR_SCALE,p->block_at,p->io_time);
    printf(",\"dispatches\":%d,\"executed\":%d,\"level\":%d",p->dispatches,p->burst - p->remaining,p->level);
    double share = sim_share(sim,p);
    if (share >= 0) printf(",\"share\":%.6f",share);
    else printf(",\"share\":null");
    if (p->first_run >= 0) printf(",\"firstRun\":%d,\"response\":%d",p->first_run,p->first_run - p->arrival);
    else printf(",\"firstRun\":null,\"response\":null");
    if (p->completion >= 0) {
        int turnaround = p->completion - p->arrival;
        printf(",\"completion\":%d,\"turnaround\":%d,\"waiting\":%d",
               p->completion,turnaround,turnaround - p->burst - p->io_time);
    } else printf(",\"completion\":null,\"turnaround\":null,\"waiting\":null");
    putchar('}');
}

static void processes_json(const Simulation *sim) {
    putchar('[');
    for (int i = 0; i < sim->total; i++) {
        if (i) putchar(',');
        process_json(sim,&sim->processes[i]);
    }
    putchar(']');
}

static void priority_json(const Simulation *sim) {
    const Process *ranked[MAX_PROCESSES];
    int count = sim->algorithm == PRIORITY ? sim_priority_rank(sim,ranked) : 0;
    printf(",\"priorityInterval\":%d,\"priorityQueue\":[",AGING_INTERVAL);
    for (int i = 0; i < count; i++)
        printf("%s{\"pid\":%d,\"base\":%d,\"effective\":%d,\"wait\":%d}",
               i ? "," : "",ranked[i]->pid,ranked[i]->priority,sim_effective_priority(sim,ranked[i]),
               sim->time-ranked[i]->ready_since);
    putchar(']');
}

/* The ready set in dispatch order, ranked by the engine itself. `tied` marks an entry whose
   key equals the leader's, so the outcome was decided by the policy's tie-breaker. */
static void ranking_json(const RankEntry *ranked, int count) {
    putchar('[');
    for (int i = 0; i < count; i++) {
        const Process *p = ranked[i].process;
        printf("%s{\"pid\":%d,\"key\":%.3f,\"tie\":%d,\"tied\":%s,\"remaining\":%d,\"vruntime\":%.3f,"
               "\"priority\":%d,\"level\":%d}",
               i ? "," : "",p->pid,ranked[i].key,ranked[i].tie,
               i && ranked[i].key == ranked[0].key ? "true" : "false",
               p->remaining,(double)p->vruntime/VR_SCALE,p->priority,p->level);
    }
    putchar(']');
}

static void timeline_json(const Simulation *sim) {
    printf("\"timeline\":[");
    for (int i = 0; i < sim->timeline_count; i++) {
        Segment segment = sim->timeline[i];
        printf("%s{\"pid\":",i ? "," : "");
        nullable_pid(segment.pid);
        printf(",\"start\":%d,\"end\":%d%s}",segment.start,segment.end,segment.overhead ? ",\"overhead\":true" : "");
    }
    putchar(']');
}

static void state_json(const Simulation *sim, int steps) {
    printf("{\"ok\":true,\"simulationTime\":%d,\"algorithm\":\"%s\",\"status\":\"%s\","
           "\"quantum\":%d,\"switchCost\":%d,\"total\":%d,\"ready\":%d,\"completed\":%d,\"runningProcess\":",
           sim->time,algorithm_names[sim->algorithm],status_names[sim->status],sim->quantum,sim->switch_cost,
           sim->total,sim->ready,sim->completed);
    nullable_pid(sim->running ? sim->running->pid : 0);
    printf(",\"switching\":%s,\"canStepBack\":%s,\"processes\":",sim->switch_left ? "true" : "false",steps > 0 ? "true" : "false");
    processes_json(sim);
    printf(",");
    timeline_json(sim);
    printf(",\"metrics\":");
    metric_json(sim_metrics(sim));
    RankEntry ranked[MAX_PROCESSES];
    int count = sim_rank_ready(sim,ranked);
    printf(",\"ranking\":");
    ranking_json(ranked,count);
    putchar(',');
    trees_json(sim);
    structures_json(sim);
    priority_json(sim);
    puts("}");
}

static void compare_json(const Simulation *live) {
    Simulation *copy = malloc(sizeof *copy);
    if (!copy) { error("INTERNAL","Unable to allocate comparison workspace"); return; }
    printf("{\"ok\":true,\"comparison\":[");
    for (Algorithm a = FCFS; a < ALGORITHM_COUNT; a++) {
        sim_init(copy);
        copy->trace = false;
        copy->switch_cost = live->switch_cost;
        sim_reset(copy,a,live->quantum);
        for (int i = 0; i < live->total; i++) sim_add(copy,live->processes[i]);
        while (copy->total && copy->status != DONE) sim_step(copy);
        printf("%s{\"algorithm\":\"%s\",\"time\":%d,\"metrics\":",a ? "," : "",algorithm_names[a],copy->time);
        metric_json(sim_metrics(copy));
        printf(",\"busy\":%d,\"idle\":%d,\"overhead\":%d,\"processes\":",copy->busy,copy->time-copy->busy-copy->overhead,copy->overhead);
        processes_json(copy);
        putchar(',');
        timeline_json(copy);
        putchar('}');
    }
    puts("]}");
    free(copy);
}

enum { MAX_TRACE_STEPS = 4096, LANE_SWITCH = 5 };
static const char *const lane_names[] = {"NEW","READY","RUNNING","BLOCKED","COMPLETED","SWITCH"};

typedef struct {
    int times[MAX_TRACE_STEPS + 1];
    unsigned char lanes[MAX_TRACE_STEPS + 1][MAX_PROCESSES]; /* state during step i (1-based) */
} TraceBuffer;

static void trace_record(const Simulation *sim, int ran, int loading, int dispatched, int waiting) {
    printf("{\"t\":%d,\"ran\":",sim->time);
    nullable_pid(ran);
    printf(",\"loading\":");
    nullable_pid(loading);
    printf(",\"dispatch\":");
    nullable_pid(dispatched);
    printf(",\"switches\":%d,\"ready\":%d,\"waiting\":%d,\"p\":[",sim->switches,sim->ready,waiting);
    /* rank = position in the engine's own dispatch order, or -1 when not ready */
    RankEntry ranked[MAX_PROCESSES];
    int count = sim_rank_ready(sim,ranked);
    for (int i = 0; i < sim->total; i++) {
        const Process *p = &sim->processes[i];
        int rank = -1;
        for (int r = 0; r < count; r++) if (ranked[r].process == p) rank = r;
        printf("%s[%d,%d,%.3f,%d,%d,%d]", i ? "," : "",(int)p->state,p->remaining,(double)p->vruntime/VR_SCALE,
               p->state == READY ? sim_effective_priority(sim,p) : p->priority,p->level,rank);
    }
    printf("]}");
}

static void trace_event(bool *first, int step, int t, const char *kind, int pid) {
    printf("%s{\"step\":%d,\"t\":%d,\"kind\":\"%s\",\"pid\":", *first ? "" : ",",step,t,kind);
    nullable_pid(pid);
    *first = false;
}

/* Replays the workload under the live policy and reports, per step, what each process was
   doing, every scheduling event with its cause, and the ranked ready set behind each dispatch. */
static void trace_json(const Simulation *live, Algorithm algorithm) {
    Simulation *sim = malloc(sizeof *sim);
    TraceBuffer *buffer = malloc(sizeof *buffer);
    if (!sim || !buffer) { free(sim); free(buffer); error("INTERNAL","Unable to allocate trace workspace"); return; }
    sim_replay_as(sim,live,algorithm,0);
    printf("{\"ok\":true,\"algorithm\":\"%s\",\"quantum\":%d,\"switchCost\":%d,\"pids\":[",
           algorithm_names[sim->algorithm],sim->quantum,sim->switch_cost);
    for (int i = 0; i < sim->total; i++) printf("%s%d", i ? "," : "",sim->processes[i].pid);
    printf("],\"steps\":[");
    trace_record(sim,0,0,0,0);
    buffer->times[0] = 0;

    /* Events are buffered by re-running: first pass prints steps, second prints events. */
    int steps = 0;
    while (sim->total && sim->status != DONE && steps < MAX_TRACE_STEPS) {
        ProcessState before[MAX_PROCESSES];
        int dispatches[MAX_PROCESSES];
        for (int i = 0; i < sim->total; i++) { before[i] = sim->processes[i].state; dispatches[i] = sim->processes[i].dispatches; }
        int busy = sim->busy, overhead = sim->overhead;
        sim_step(sim);
        steps++;
        int ran = sim->busy > busy ? sim->timeline[sim->timeline_count-1].pid : 0;
        int loading = sim->overhead > overhead ? sim->timeline[sim->timeline_count-1].pid : 0;
        int dispatched = 0, waiting = 0;
        for (int i = 0; i < sim->total; i++) {
            int pid = sim->processes[i].pid;
            if (sim->processes[i].dispatches != dispatches[i]) dispatched = pid;
            unsigned char lane = pid == loading ? LANE_SWITCH : pid == ran ? RUNNING : (unsigned char)before[i];
            /* A process dispatched into switch overhead was READY until this step began. */
            if (lane == RUNNING && pid != ran) lane = READY;
            buffer->lanes[steps][i] = lane;
            waiting += lane == READY;
        }
        buffer->times[steps] = sim->time;
        putchar(',');
        trace_record(sim,ran,loading,dispatched,waiting);
    }
    bool truncated = sim->total && sim->status != DONE;
    printf("],\"truncated\":%s,\"lanes\":[",truncated ? "true" : "false");
    for (int i = 0; i < sim->total; i++) {
        printf("%s{\"pid\":%d,\"spans\":[", i ? "," : "",sim->processes[i].pid);
        int start = 0;
        for (int s = 1; s <= steps; s++) {
            if (s < steps && buffer->lanes[s+1][i] == buffer->lanes[s][i]) continue;
            printf("%s{\"state\":\"%s\",\"start\":%d,\"end\":%d}", start ? "," : "",
                   lane_names[buffer->lanes[s][i]],buffer->times[start],buffer->times[s]);
            start = s;
        }
        printf("]}");
    }

    /* Second pass: replay again, now emitting causal events. */
    printf("],\"events\":[");
    sim_replay_as(sim,live,algorithm,0);
    bool first = true;
    for (int i = 0; i < sim->total; i++)
        if (sim->processes[i].state == READY) { trace_event(&first,0,0,"ARRIVE",sim->processes[i].pid); putchar('}'); }
    for (int step = 1; step <= steps; step++) {
        ProcessState before[MAX_PROCESSES];
        int dispatches[MAX_PROCESSES], last_pid = sim->last_pid, start = sim->time;
        unsigned switches = (unsigned)sim->switches, demotions = sim->demotions, boosts = sim->boosts, preemptions = sim->mlfq_preemptions;
        int busy = sim->busy;
        for (int i = 0; i < sim->total; i++) { before[i] = sim->processes[i].state; dispatches[i] = sim->processes[i].dispatches; }
        RankEntry ranked[MAX_PROCESSES];
        int ranked_count = sim_rank_ready(sim,ranked);
        sim_step(sim);
        if (sim->busy == busy && !sim->running && sim->time > start && sim->timeline[sim->timeline_count-1].pid == 0) {
            trace_event(&first,step,start,"IDLE",0);
            printf(",\"until\":%d}",sim->time);
        }
        for (int i = 0; i < sim->total; i++) {
            if (sim->processes[i].dispatches == dispatches[i]) continue;
            trace_event(&first,step,start,"DISPATCH",sim->processes[i].pid);
            printf(",\"ranked\":");
            ranking_json(ranked,ranked_count);
            putchar('}');
            if ((unsigned)sim->switches != switches) {
                trace_event(&first,step,start,"SWITCH",sim->processes[i].pid);
                printf(",\"from\":%d,\"cost\":%d}",last_pid,sim->switch_cost);
            }
        }
        for (int i = 0; i < sim->total; i++) {
            const Process *p = &sim->processes[i];
            if (p->state == before[i] && !(p->state == READY && p->dispatches != dispatches[i])) continue;
            if (p->state == COMPLETED) {
                trace_event(&first,step,sim->time,"COMPLETE",p->pid);
                printf(",\"turnaround\":%d}",p->completion - p->arrival);
            } else if (p->state == BLOCKED) {
                trace_event(&first,step,sim->time,"BLOCK",p->pid);
                printf(",\"until\":%d}",sim->time + p->io_time);
            } else if (p->state == READY && (before[i] == RUNNING || p->dispatches != dispatches[i])) {
                const char *cause = sim->demotions != demotions ? "DEMOTED" : sim->mlfq_preemptions != preemptions ? "HIGHER_LEVEL" : "SLICE";
                trace_event(&first,step,sim->time,"PREEMPT",p->pid);
                printf(",\"remaining\":%d,\"level\":%d,\"cause\":\"%s\"}",p->remaining,p->level,cause);
            }
        }
        for (int i = 0; i < sim->total; i++) {
            const Process *p = &sim->processes[i];
            if (p->state != READY || before[i] == READY || before[i] == RUNNING || p->dispatches != dispatches[i]) continue;
            trace_event(&first,step,sim->time,before[i] == NEW ? "ARRIVE" : "WAKE",p->pid);
            putchar('}');
        }
        if (sim->boosts != boosts) { trace_event(&first,step,sim->time,"BOOST",0); putchar('}'); }
    }
    puts("]}");
    free(buffer);
    free(sim);
}

static void predict_json(const Simulation *sim, int guess) {
    int at;
    int answer = sim_next_dispatch(sim,&at);
    if (answer < 0) { error("INTERNAL","Unable to allocate prediction workspace"); return; }
    RankEntry ranked[MAX_PROCESSES];
    int count = sim_rank_ready(sim,ranked);
    printf("{\"ok\":true,\"guess\":");
    nullable_pid(guess);
    printf(",\"answer\":");
    nullable_pid(answer);
    printf(",\"at\":%d,\"now\":%d,\"correct\":%s,\"running\":",at,sim->time,answer && answer == guess ? "true" : "false");
    nullable_pid(sim->running ? sim->running->pid : 0);
    printf(",\"ranking\":");
    ranking_json(ranked,count);
    puts("}");
}

static void smp_metrics_json(const SmpRun *run) {
    double waiting = 0, turnaround = 0, response = 0;
    int done = 0;
    for (int i = 0; i < run->task_count; i++) {
        const SmpTask *t = &run->tasks[i];
        if (t->completion < 0) continue;
        int tat = t->completion - t->arrival;
        turnaround += tat;
        waiting += tat - t->burst - t->io_time;
        response += t->first_run - t->arrival;
        done++;
    }
    int min_busy = run->busy[0], max_busy = run->busy[0], total_busy = 0;
    for (int core = 0; core < run->cores; core++) {
        if (run->busy[core] < min_busy) min_busy = run->busy[core];
        if (run->busy[core] > max_busy) max_busy = run->busy[core];
        total_busy += run->busy[core];
    }
    printf("{\"makespan\":%d,\"waiting\":%.6f,\"turnaround\":%.6f,\"response\":%.6f,\"utilization\":%.6f,"
           "\"migrations\":%d,\"steals\":%d,\"balances\":%d,\"imbalance\":%d,\"completed\":%d}",
           run->time,done ? waiting/done : 0,done ? turnaround/done : 0,done ? response/done : 0,
           run->time ? 100.0*total_busy/(run->time*run->cores) : 0,
           run->migrations,run->steals,run->balances,max_busy-min_busy,done);
}

static void smp_json(const Simulation *sim, int cores, int balance, bool steal) {
    SmpRun *run = malloc(sizeof *run);
    if (!run) { error("INTERNAL","Unable to allocate multicore workspace"); return; }
    smp_run(run,sim->processes,sim->total,1,sim->quantum,0,false);
    int baseline = run->time;
    smp_run(run,sim->processes,sim->total,cores,sim->quantum,balance,steal);
    printf("{\"ok\":true,\"cores\":%d,\"threads\":%d,\"hostCpus\":%d,\"quantum\":%d,\"balance\":%d,\"steal\":%s,\"truncated\":%s,"
           "\"baselineTime\":%d,\"speedup\":%.6f,\"metrics\":",
           run->cores,run->threads,smp_host_cpus(),run->quantum,run->balance,steal ? "true" : "false",run->truncated ? "true" : "false",
           baseline,run->time ? (double)baseline/run->time : 0);
    smp_metrics_json(run);
    printf(",\"coreStats\":[");
    for (int core = 0; core < run->cores; core++)
        printf("%s{\"core\":%d,\"busy\":%d,\"utilization\":%.6f}", core ? "," : "",core,run->busy[core],
               run->time ? 100.0*run->busy[core]/run->time : 0);
    printf("],\"timelines\":[");
    for (int core = 0; core < run->cores; core++) {
        printf("%s[", core ? "," : "");
        for (int i = 0; i < run->segment_count[core]; i++)
            printf("%s{\"pid\":%d,\"start\":%d,\"end\":%d}", i ? "," : "",run->segments[core][i].pid,
                   run->segments[core][i].start,run->segments[core][i].end);
        putchar(']');
    }
    printf("],\"events\":[");
    for (int i = 0; i < run->event_count; i++) {
        const SmpEvent *e = &run->events[i];
        printf("%s{\"t\":%d,\"kind\":\"%s\",\"pid\":%d,\"from\":%d,\"to\":%d}", i ? "," : "",
               e->time,smp_event_names[e->kind],e->pid,e->from,e->to);
    }
    printf("],\"samples\":[");
    for (int i = 0; i < run->sample_count; i++) {
        printf("%s{\"t\":%d,\"lengths\":[", i ? "," : "",run->samples[i].time);
        for (int core = 0; core < run->cores; core++) printf("%s%d", core ? "," : "",run->samples[i].lengths[core]);
        printf("]}");
    }
    printf("],\"processes\":[");
    for (int i = 0; i < run->task_count; i++) {
        const SmpTask *t = &run->tasks[i];
        printf("%s{\"pid\":%d,\"completion\":%d,\"turnaround\":%d,\"waiting\":%d,\"response\":%d,\"migrations\":%d,\"cores\":[",
               i ? "," : "",t->pid,t->completion,t->completion - t->arrival,
               t->completion - t->arrival - t->burst - t->io_time,t->first_run - t->arrival,t->migrations);
        bool first = true;
        for (int core = 0; core < run->cores; core++)
            if (t->cores_used & (1u << core)) { printf("%s%d", first ? "" : ",",core); first = false; }
        printf("]}");
    }
    /* Wall-clock trace of the core threads, in microseconds: [kind, unit, cpu, start, end] */
    printf("],\"threadTrace\":{\"wallUs\":%.1f,\"kinds\":[", run->wall_ns / 1000.0);
    for (int k = 0; k < SMP_SPAN_KINDS; k++) printf("%s\"%s\"", k ? "," : "",smp_span_names[k]);
    printf("],\"threads\":[");
    for (int core = 0; core < run->threads; core++) {
        printf("%s[", core ? "," : "");
        for (int i = 0; i < run->span_count[core]; i++) {
            const SmpSpan *sp = &run->spans[core][i];
            printf("%s[%d,%d,%d,%.1f,%.1f]", i ? "," : "",sp->kind,sp->unit,sp->cpu,sp->start / 1000.0,sp->end / 1000.0);
        }
        putchar(']');
    }
    puts("]}}");
    free(run);
}

typedef enum { LAB_TREE, LAB_HEAP, LAB_HASH, LAB_QUEUE, LAB_CIRCULAR, LAB_KIND_COUNT } LabKind;

typedef struct {
    Simulation state;
    Process samples[LAB_KIND_COUNT][MAX_PROCESSES];
} Lab;

static void lab_json(const Lab *lab, const char *message) {
    printf("{\"ok\":true,\"message\":");
    quoted(message);
    putchar(',');
    trees_json(&lab->state);
    structures_json(&lab->state);
    puts("}");
}

static void lab_operation(Lab *lab, const Object *object) {
    static const char *const kinds[] = {"tree","heap","hash","queue","circular"};
    const char *kind = get_string(object,"kind");
    const char *action = get_string(object,"action");
    Simulation *s = &lab->state;
    if (strcmp(action,"reset") == 0) {
        memset(lab->samples,0,sizeof lab->samples);
        sim_init(s);
        lab_json(lab,"Cleared all lab structures");
        return;
    }
    LabKind k = LAB_TREE;
    while (k < LAB_KIND_COUNT && strcmp(kinds[k],kind)) k++;
    bool insert = strcmp(action,"insert") == 0;
    bool search = strcmp(action,"search") == 0;
    bool remove = strcmp(action,"delete") == 0;
    bool extract = strcmp(action,"extract") == 0;
    bool peek = strcmp(action,"peek") == 0;
    if (k == LAB_KIND_COUNT ||
        !(insert || ((search || remove) && (k == LAB_TREE || k == LAB_HASH)) ||
          ((extract || peek) && (k != LAB_HASH)))) {
        error("INVALID","Unsupported lab operation");
        return;
    }
    int pid = get_int(object,"pid",0);
    int key = get_int(object,"key",0);
    if (((insert || search || remove) && (pid < 1 || pid > 999999)) || key < 0 || key > MAX_INPUT_TIME) {
        error("INVALID","PID must be 1–999999 and key must be 0–4096");
        return;
    }
    Process *samples = lab->samples[k];
    int match = -1, free_slot = -1;
    for (int i = 0; i < MAX_PROCESSES; i++) {
        if ((insert || search || remove) && samples[i].pid == pid) match = i;
        if (!samples[i].pid && free_slot < 0) free_slot = i;
    }
    if (insert && (match >= 0 || free_slot < 0)) {
        error("CONFLICT",match >= 0 ? "PID already exists in this lab structure" : "Lab structure is full");
        return;
    }
    s->frame_count = 0;
    if (k == LAB_TREE) {
        TreeFrame *before = &s->frames[s->frame_count++];
        *before = (TreeFrame){.event="BEFORE"};
        sim_tree_frame(&s->tree,before);
    }
    Process *result = NULL;
    if (insert) {
        result = &samples[free_slot];
        *result = (Process){.pid=pid,.vruntime=(int64_t)key*VR_SCALE};
        switch (k) {
            case LAB_TREE: rb_insert(&s->tree,&s->nodes[free_slot],result); break;
            case LAB_HEAP: heap_insert(&s->shortest,(HeapItem){key,0,result}); break;
            case LAB_HASH: hash_insert(&s->registry,result); break;
            case LAB_QUEUE: queue_push(&s->queue,&s->queue_nodes[free_slot],result); break;
            case LAB_CIRCULAR: circular_push(&s->circular,result); break;
            case LAB_KIND_COUNT: break;
        }
    } else {
        HeapItem item;
        const HeapItem *heap_min;
        RBNode *node;
        switch (k) {
            case LAB_TREE:
                node = (extract || peek) ? rb_min(&s->tree) : rb_search(&s->tree,(int64_t)key*VR_SCALE,pid);
                if (node) {
                    result = node->process;
                    if (remove || extract) rb_delete(&s->tree,node);
                }
                break;
            case LAB_HEAP:
                heap_min = heap_peek(&s->shortest);
                if (peek && heap_min) result = heap_min->process;
                if (extract && heap_extract(&s->shortest,&item)) result = item.process;
                break;
            case LAB_HASH:
                result = hash_search(&s->registry,pid);
                if (remove && result) hash_delete(&s->registry,pid);
                break;
            case LAB_QUEUE: result = peek ? queue_peek(&s->queue) : queue_pop(&s->queue); break;
            case LAB_CIRCULAR:
                result = peek ? (s->circular.size ? s->circular.items[s->circular.front] : NULL) : circular_pop(&s->circular);
                break;
            case LAB_KIND_COUNT: break;
        }
    }
    if (s->frame_count > 1) {
        TreeFrame *after = &s->frames[s->frame_count++];
        *after = (TreeFrame){.event="AFTER"};
        sim_tree_frame(&s->tree,after);
    } else s->frame_count = 0;
    char message[80];
    if (result) {
        const char *verb = insert ? "Inserted" : search || peek ? "Found" : "Removed";
        snprintf(message,sizeof message,"%s P%d",verb,result->pid);
        if (remove || extract) *result = (Process){0};
    } else snprintf(message,sizeof message,"No matching entry");
    lab_json(lab,message);
}

static bool read_process(const Object *request, Process *p) {
    const char *name = get_string(request,"name");
    size_t bytes = strlen(name);
    if (bytes == 0 || bytes >= sizeof p->name) return false;
    bool nonspace = false;
    for (size_t i = 0; i < bytes; i++) {
        if ((unsigned char)name[i] < 32 || name[i] == 127) return false;
        nonspace |= name[i] != ' ';
    }
    if (!nonspace) return false;
    *p = (Process){
        .pid=get_int(request,"pid",0),.arrival=get_int(request,"arrival",0),.burst=get_int(request,"burst",0),
        .priority=get_int(request,"priority",0),.weight=get_int(request,"weight",1024),
        .block_at=get_int(request,"blockAt",0),.io_time=get_int(request,"ioTime",0)
    };
    memcpy(p->name,name,bytes+1);
    return sim_valid_process(p);
}

static bool load_workload(Simulation *sim, const char *preset) {
    static const Process sample[] = {
        {.pid=104,.name="Render worker",.arrival=0,.burst=9,.weight=1024},
        {.pid=101,.name="Indexer",.arrival=0,.burst=8,.weight=1024,.block_at=3,.io_time=4},
        {.pid=107,.name="Audio service",.arrival=0,.burst=5,.weight=2048,.priority=-5},
        {.pid=103,.name="Log parser",.arrival=0,.burst=4,.weight=768,.priority=5},
        {.pid=105,.name="Backup task",.arrival=4,.burst=6,.weight=512,.priority=10}
    };
    static const Process convoy[] = {
        {.pid=201,.name="Video encoding",.arrival=0,.burst=35,.weight=1024},
        {.pid=202,.name="Read clipboard",.arrival=1,.burst=2,.weight=1024},
        {.pid=203,.name="Open terminal",.arrival=2,.burst=3,.weight=1024},
        {.pid=204,.name="Text input",.arrival=3,.burst=1,.weight=1024},
        {.pid=205,.name="Thumbnail decode",.arrival=6,.burst=5,.weight=1024}
    };
    static const Process interactive[] = {
        {.pid=301,.name="Audio buffer",.arrival=0,.burst=6,.weight=2048,.priority=-6,.block_at=2,.io_time=5},
        {.pid=302,.name="Background sync",.arrival=1,.burst=13,.weight=384,.priority=8,.block_at=4,.io_time=10},
        {.pid=303,.name="UI compositor",.arrival=3,.burst=5,.weight=2048,.priority=-8},
        {.pid=304,.name="Search index",.arrival=5,.burst=12,.weight=768,.priority=5},
        {.pid=305,.name="Network response",.arrival=32,.burst=3,.weight=1024,.priority=-3}
    };
    static const Process aging[] = {
        {.pid=401,.name="Batch housekeeping",.arrival=0,.burst=5,.weight=512,.priority=8},
        {.pid=402,.name="Initial service load",.arrival=0,.burst=40,.weight=1024,.priority=0},
        {.pid=403,.name="Interactive request",.arrival=35,.burst=4,.weight=1024,.priority=1},
        {.pid=404,.name="UI refresh",.arrival=40,.burst=5,.weight=1024,.priority=0},
        {.pid=405,.name="Telemetry flush",.arrival=42,.burst=3,.weight=1024,.priority=6}
    };
    const Process *processes = NULL;
    size_t count = 0;
    if (strcmp(preset,"mixed") == 0) {
        processes = sample; count = sizeof sample / sizeof *sample;
    } else if (strcmp(preset,"convoy") == 0) {
        processes = convoy; count = sizeof convoy / sizeof *convoy;
    } else if (strcmp(preset,"interactive") == 0) {
        processes = interactive; count = sizeof interactive / sizeof *interactive;
    } else if (strcmp(preset,"aging") == 0) {
        processes = aging; count = sizeof aging / sizeof *aging;
    } else return false;
    Algorithm algorithm = sim->algorithm;
    int quantum = sim->quantum, switch_cost = sim->switch_cost;
    sim_init(sim);
    sim->switch_cost = switch_cost;
    sim_reset(sim,algorithm,quantum);
    for (size_t i = 0; i < count; i++) sim_add(sim,processes[i]);
    return true;
}

typedef struct {
    Simulation initial;
    int steps;
} StepHistory;

static void advance(Simulation *sim, StepHistory *history) {
    if (history->steps == 0) history->initial = *sim;
    sim_step(sim);
    history->steps++;
}

static void dispatch(Simulation *sim, Lab *lab, StepHistory *history, const Object *object) {
    const char *op = get_string(object,"op");
    if (strcmp(op,"labState") == 0) { lab_json(lab,""); return; }
    if (strcmp(op,"lab") == 0) { lab_operation(lab,object); return; }
    if (strcmp(op,"labExample") == 0) {
        Algorithm algorithm = FCFS;
        const char *name = get_string(object,"algorithm");
        while (algorithm < ALGORITHM_COUNT && strcmp(name,algorithm_names[algorithm])) algorithm++;
        if (algorithm == ALGORITHM_COUNT) { error("INVALID","Unknown scheduling algorithm"); return; }
        Simulation *example = malloc(sizeof *example);
        if (!example) { error("INTERNAL","Unable to allocate lab example"); return; }
        sim_init(example);
        sim_reset(example,algorithm,3);
        load_workload(example,"mixed");
        state_json(example,0);
        free(example);
        return;
    }
    if (strcmp(op,"compare") == 0) { compare_json(sim); return; }
    if (strcmp(op,"trace") == 0) {
        /* Optional algorithm: trace the same workload under another policy. */
        const char *name = get_string(object,"algorithm");
        Algorithm algorithm = sim->algorithm;
        if (*name) {
            algorithm = FCFS;
            while (algorithm < ALGORITHM_COUNT && strcmp(name,algorithm_names[algorithm])) algorithm++;
            if (algorithm == ALGORITHM_COUNT) { error("INVALID","Unknown scheduling algorithm"); return; }
        }
        trace_json(sim,algorithm);
        return;
    }
    if (strcmp(op,"predict") == 0) {
        int guess = get_int(object,"pid",0);
        if (guess < 0 || guess > 999999) { error("INVALID","Invalid PID"); return; }
        if (guess && !hash_search(&sim->registry,guess)) { error("NOT_FOUND","Process does not exist"); return; }
        predict_json(sim,guess);
        return;
    }
    if (strcmp(op,"smp") == 0) {
        int cores = get_int(object,"cores",2), balance = get_int(object,"balance",0), steal = get_int(object,"steal",0);
        if (cores < 1 || cores > MAX_CORES || balance < 0 || balance > 64 || steal < 0 || steal > 1) {
            error("INVALID","Cores must be 1-4, balance interval 0-64, steal 0 or 1");
            return;
        }
        smp_json(sim,cores,balance,steal == 1);
        return;
    }
    if (strcmp(op,"tick") == 0) {
        if (sim->status == ACTIVE) advance(sim,history);
        printf("{\"ok\":true,\"status\":\"%s\"}\n",status_names[sim->status]);
        return;
    }
    if (strcmp(op,"add") == 0) {
        Process process;
        if (!read_process(object,&process)) { error("INVALID","Invalid process. Check the field ranges."); return; }
        if (!sim_add(sim,process)) { error("CONFLICT","Process limit, duplicate PID, or workload already started"); return; }
    } else if (strcmp(op,"replace") == 0) {
        Process process;
        int old_pid = get_int(object,"oldPid",0);
        if (old_pid <= 0 || old_pid > 999999 || !read_process(object,&process)) {
            error("INVALID","Invalid process. Check the field ranges.");
            return;
        }
        if (sim->status != INITIAL && get_int(object,"rewind",0) != 1) {
            error("CONFLICT","Editing this workload requires rewinding the simulation.");
            return;
        }
        if (!hash_search(&sim->registry,old_pid)) { error("NOT_FOUND","Process does not exist"); return; }
        if (!sim_replace(sim,old_pid,process)) { error("CONFLICT","PID is already in use"); return; }
    } else if (strcmp(op,"remove") == 0) {
        if (sim->status != INITIAL) { error("CONFLICT","Reset before editing the workload"); return; }
        int pid = get_int(object,"pid",0);
        if (pid <= 0 || pid > 999999) { error("INVALID","Invalid PID"); return; }
        if (!sim_remove(sim,pid)) { error("NOT_FOUND","Process does not exist"); return; }
    } else if (strcmp(op,"configure") == 0) {
        const char *name = get_string(object,"algorithm");
        Algorithm a = FCFS;
        while (a < ALGORITHM_COUNT && strcmp(name,algorithm_names[a])) a++;
        int quantum = get_int(object,"quantum",sim->quantum);
        int switch_cost = get_int(object,"switchCost",sim->switch_cost);
        if (a == ALGORITHM_COUNT || quantum < 1 || quantum > 64 || switch_cost < 0 || switch_cost > MAX_SWITCH_COST) {
            error("INVALID","Choose a supported algorithm, a quantum from 1 to 64, and a switch cost from 0 to 8");
            return;
        }
        if (sim->status != INITIAL) { error("CONFLICT","Reset before changing algorithm or quantum"); return; }
        sim->switch_cost = switch_cost;
        sim_reset(sim,a,quantum);
    } else if (strcmp(op,"reset") == 0) {
        sim_reset(sim,sim->algorithm,sim->quantum);
    } else if (strcmp(op,"clear") == 0) {
        Algorithm algorithm = sim->algorithm;
        int quantum = sim->quantum, switch_cost = sim->switch_cost;
        sim_init(sim);
        sim->switch_cost = switch_cost;
        sim_reset(sim,algorithm,quantum);
    } else if (strcmp(op,"sample") == 0 || strcmp(op,"workload") == 0) {
        if (sim->status == ACTIVE) { error("CONFLICT","Pause before loading a new workload"); return; }
        const char *preset = strcmp(op,"sample") == 0 ? "mixed" : get_string(object,"preset");
        if (!load_workload(sim,preset)) { error("INVALID","Unknown workload preset"); return; }
    } else if (strcmp(op,"start") == 0 || strcmp(op,"resume") == 0) {
        bool start = strcmp(op,"start") == 0;
        if (!sim->total || sim->status != (start ? INITIAL : PAUSED)) {
            error("CONFLICT",start ? "Start requires a fresh, nonempty workload" : "Simulation must be paused");
            return;
        }
        sim->status = ACTIVE;
    } else if (strcmp(op,"pause") == 0) {
        if (sim->status != ACTIVE) { error("CONFLICT","Simulation must be running"); return; }
        sim->status = PAUSED;
    } else if (strcmp(op,"step") == 0) {
        if (!sim->total || sim->status == ACTIVE || sim->status == DONE) {
            error("CONFLICT","Step requires a fresh or paused workload");
            return;
        }
        advance(sim,history);
    } else if (strcmp(op,"back") == 0) {
        if (sim->status == ACTIVE || !history->steps) {
            error("CONFLICT","Pause playback and advance at least one step before stepping back");
            return;
        }
        /* The initial copy retains pointers into sim, whose address stays fixed. */
        *sim = history->initial;
        history->steps--;
        sim->status = history->steps == 0 ? INITIAL : PAUSED;
        for (int i = 0; i < history->steps; i++) sim_step(sim);
    } else if (strcmp(op,"state") != 0) {
        error("INVALID","Unknown engine command");
        return;
    }
    if (sim->status == INITIAL) history->steps = 0;
    state_json(sim,history->steps);
}

void protocol_run(FILE *input) {
    Simulation *sim = malloc(sizeof *sim);
    Lab *lab = calloc(1,sizeof *lab);
    StepHistory *history = calloc(1,sizeof *history);
    if (!sim || !lab || !history) { free(sim); free(lab); free(history); return; }
    sim_init(sim);
    sim_init(&lab->state);
    char line[LINE_LENGTH];
    while (fgets(line,sizeof line,input)) {
        Object object = {0};
        if (!strchr(line,'\n') && !feof(input)) {
            int ch;
            while ((ch = fgetc(input)) != EOF && ch != '\n') {}
            error("INVALID","Request exceeds line limit");
        } else if (!parse(line,&object)) error("INVALID","Malformed JSON request");
        else dispatch(sim,lab,history,&object);
        fflush(stdout);
    }
    free(history);
    free(lab);
    free(sim);
}
