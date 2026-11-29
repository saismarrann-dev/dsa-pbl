#include "scheduler.h"

Metrics sim_metrics(const Simulation *sim) {
    Metrics metrics = {.switches = sim->switches, .completed = sim->completed, .overhead = sim->overhead};
    double shares = 0, squared_shares = 0;
    int eligible = 0;
    for (int i = 0; i < MAX_PROCESSES; i++) {
        const Process *p = &sim->processes[i];
        if (!p->pid || p->arrival >= sim->time) continue;
        double share = sim_share(sim, p);
        shares += share;
        squared_shares += share * share;
        eligible++;
        if (p->state == COMPLETED) {
            int turnaround = p->completion - p->arrival;
            metrics.turnaround += turnaround;
            metrics.waiting += turnaround - p->burst - p->io_time;
            metrics.response += p->first_run - p->arrival;
        }
    }
    if (sim->completed) {
        metrics.waiting /= sim->completed;
        metrics.turnaround /= sim->completed;
        metrics.response /= sim->completed;
    }
    if (sim->time) {
        metrics.utilization = 100.0 * sim->busy / sim->time;
        metrics.throughput = (double)sim->completed / sim->time;
    }
    if (squared_shares) metrics.fairness = shares * shares / (eligible * squared_shares);
    return metrics;
}

/* Jain's x_i: CPU service received divided by time spent in the system so far. */
double sim_share(const Simulation *sim, const Process *p) {
    if (!p->pid || p->arrival >= sim->time) return -1;
    int finish = p->state == COMPLETED ? p->completion : sim->time;
    return (double)(p->burst - p->remaining) / (finish - p->arrival);
}
