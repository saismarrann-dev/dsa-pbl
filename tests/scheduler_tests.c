#include "scheduler.h"
#include <assert.h>
#include <stdlib.h>

static Process process(int pid, int arrival, int burst) {
    return (Process){.pid=pid, .arrival=arrival, .burst=burst, .weight=1024, .name="Task"};
}

static void run(Simulation *sim) {
    int watchdog = 10000;
    while (sim->status != DONE && watchdog--) {
        sim_step(sim);
        assert(rb_valid(&sim->tree));
    }
    assert(watchdog > 0);
}

void test_scheduler(void) {
    Simulation *sim = malloc(sizeof *sim);
    assert(sim);
    sim_init(sim);
    assert(!sim_add(sim, process(3,0,0)));
    assert(sim_add(sim, process(1,2,5)));
    assert(sim_add(sim, process(2,2,1)));
    assert(!sim_add(sim, process(1,0,2)));
    assert(sim_add(sim, process(3,3,2)));
    assert(sim_remove(sim,2) && hash_search(&sim->registry,3) == &sim->processes[1]);
    assert(sim_add(sim, process(2,2,1)));

    const int first_pid[] = {1,2,1,1,1,1};
    for (Algorithm a = FCFS; a < ALGORITHM_COUNT; a++) {
        sim_reset(sim, a, 2);
        run(sim);
        assert(sim->timeline[0].pid == 0 && sim->timeline[0].end == 2);
        assert(sim->timeline[1].pid == first_pid[a]);
        assert(sim->busy == 8 && sim->time == 10 && sim->completed == 3);
        assert(!sim_remove(sim, 1));
        Metrics m = sim_metrics(sim);
        assert(m.utilization == 80 && m.turnaround >= 1 && m.fairness > 0 && m.fairness <= 1.000001);
    }
    sim_reset(sim, RR, 1);
    run(sim);
    assert(sim->timeline[1].pid == 1 && sim->timeline[2].pid == 2 &&
           sim->timeline[3].pid == 3 && sim->timeline[4].pid == 1);

    sim_init(sim);
    Process io = process(5,0,4);
    io.block_at = 1;
    io.io_time = 3;
    for (Algorithm a = FCFS; a < ALGORITHM_COUNT; a++) {
        sim_init(sim);
        sim_reset(sim, a, 8);
        assert(sim_add(sim, io));
        sim_step(sim);
        assert(sim->processes[0].state == BLOCKED && sim->time == 1);
        run(sim);
        assert(sim->time == 7 && sim->busy == 4 && sim->timeline_count == 3);
        assert(sim_metrics(sim).waiting == 0);
    }

    sim_init(sim);
    sim_reset(sim, CFS, 1);
    Process light = process(1,0,12);
    Process heavy = process(2,0,12);
    heavy.weight = 2048;
    assert(sim_add(sim, light) && sim_add(sim, heavy));
    for (int i = 0; i < 8; i++) sim_step(sim);
    assert(heavy.burst - sim->processes[1].remaining > light.burst - sim->processes[0].remaining);
    run(sim);
    sim_init(sim);
    sim_reset(sim, PRIORITY, 2);
    Process low = process(1,0,2), cpu = process(2,0,41), new = process(3,41,1);
    low.priority = 8;
    assert(sim_add(sim,low) && sim_add(sim,cpu) && sim_add(sim,new));
    while (sim->time < 41) sim_step(sim);
    const Process *ranked[MAX_PROCESSES];
    assert(sim_priority_rank(sim,ranked) == 2);
    assert(ranked[0]->pid == 1 && sim_effective_priority(sim,ranked[0]) == 0);
    sim_step(sim);
    assert(sim->running->pid == 1);
    run(sim);
    assert(sim->processes[0].dispatches == 1);
    free(sim);
}
