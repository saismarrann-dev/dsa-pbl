#include "scheduler.h"
#include "smp.h"
#include <assert.h>
#include <stdlib.h>

static Process task(int pid, int arrival, int burst) {
    return (Process){.pid=pid, .arrival=arrival, .burst=burst, .weight=1024, .name="Task"};
}

static void run(Simulation *sim) {
    for (int watchdog = 10000; sim->status != DONE && watchdog; watchdog--) sim_step(sim);
    assert(sim->status == DONE);
}

/* MLFQ demotion, preemption by a higher queue, and priority boost. */
static void test_mlfq(Simulation *sim) {
    sim_init(sim);
    sim_reset(sim, MLFQ, 2);
    assert(sim_add(sim, task(1,0,50)) && sim_add(sim, task(2,5,2)));
    while (sim->time < 2) sim_step(sim);
    assert(sim->processes[0].level == 1 && sim->demotions == 1);
    while (sim->time < 6) sim_step(sim);
    /* P2 arrives at level 0 and preempts the demoted CPU-bound task. */
    assert(sim->running && sim->running->pid == 2);
    assert(sim->mlfq_preemptions == 1);
    run(sim);
    assert(sim->processes[1].completion == 7 && sim->boosts >= 1);
    assert(sim->busy == 52 && sim->completed == 2 && sim->processes[0].level > 0);
}

/* Each context switch costs switch_cost units of time that run no process. */
static void test_switch_cost(Simulation *sim) {
    sim_init(sim);
    sim->switch_cost = 2;
    sim_reset(sim, RR, 1);
    assert(sim_add(sim, task(1,0,2)) && sim_add(sim, task(2,0,2)));
    run(sim);
    assert(sim->busy == 4 && sim->switches == 3 && sim->overhead == 6 && sim->time == 10);
    assert(sim->timeline[1].overhead && sim->timeline[1].pid == 2);
    Metrics m = sim_metrics(sim);
    assert(m.utilization == 40 && m.overhead == 6);
}

/* The engine's own ranking predicts each dispatch it then makes. */
static void test_ranking(Simulation *sim) {
    for (Algorithm a = FCFS; a < ALGORITHM_COUNT; a++) {
        sim_init(sim);
        sim_reset(sim, a, 2);
        assert(sim_add(sim, task(1,0,5)) && sim_add(sim, task(2,0,3)) && sim_add(sim, task(3,1,1)));
        while (sim->status != DONE) {
            RankEntry ranked[MAX_PROCESSES];
            int count = sim_rank_ready(sim, ranked);
            int at, next = sim_next_dispatch(sim, &at);
            bool dispatching = !sim->running && count;
            sim_step(sim);
            if (dispatching) assert(sim->running ? sim->timeline[sim->timeline_count-1].pid == ranked[0].process->pid
                                                 : next == ranked[0].process->pid);
            if (dispatching) assert(next == ranked[0].process->pid);
        }
    }
}

static void test_multicore(void) {
    SmpRun *smp = malloc(sizeof *smp);
    assert(smp);
    Process work[4] = {task(1,0,6), task(2,0,6), task(3,0,6), task(4,0,6)};
    smp_run(smp, work, 4, 1, 3, 0, false);
    assert(smp->time == 24 && smp->busy[0] == 24 && smp->completed == 4);
    smp_run(smp, work, 4, 2, 3, 0, false);
    assert(smp->time == 12 && smp->busy[0] == 12 && smp->busy[1] == 12);
    smp_run(smp, work, 4, 4, 3, 0, false);
    assert(smp->time == 6 && smp->migrations == 0);
    assert(smp->threads == 4); /* one POSIX thread per simulated core */
    assert(smp_host_cpus() >= 1);

    /* Long jobs pile onto core 0 after core 1's short job ends: stealing rebalances them. */
    Process skew[5] = {task(1,0,2), task(2,0,2), task(3,0,6), task(4,0,6), task(5,0,6)};
    smp_run(smp, skew, 5, 2, 2, 0, false);
    int without = smp->time;
    assert(without == 14);
    smp_run(smp, skew, 5, 2, 2, 0, true);
    assert(smp->steals >= 1 && smp->time < without);
    /* Stealing crosses threads, yet the cores take turns, so every run gives the same schedule. */
    int stolen = smp->time, steals = smp->steals, events = smp->event_count;
    for (int repeat = 0; repeat < 50; repeat++) {
        smp_run(smp, skew, 5, 2, 2, 0, true);
        assert(smp->time == stolen && smp->steals == steals && smp->event_count == events);
    }
    /* Each thread recorded its own wall-clock spans, including waiting for its turn to steal. */
    bool turns = false;
    for (int core = 0; core < smp->threads; core++) {
        assert(smp->span_count[core] > 0);
        for (int i = 0; i < smp->span_count[core]; i++) {
            assert(smp->spans[core][i].end >= smp->spans[core][i].start);
            turns |= smp->spans[core][i].kind == SPAN_TURN;
        }
    }
    assert(turns && smp->wall_ns > 0);
    smp_run(smp, skew, 5, 2, 2, 3, false);
    assert(smp->balances >= 1);
    for (int i = 0; i < smp->task_count; i++) assert(smp->tasks[i].completion > 0);
    free(smp);
}

void test_extensions(void) {
    Simulation *sim = malloc(sizeof *sim);
    assert(sim);
    test_mlfq(sim);
    test_switch_cost(sim);
    test_ranking(sim);
    free(sim);
    test_multicore();
}
