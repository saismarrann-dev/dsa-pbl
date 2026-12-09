/* The policy poster colours, deepened a little where the poster tone is too pale for a mark on white. */
export const policyColors = {
  FCFS: '#f5bd00', SJF: '#8cc63f', RR: '#ff6a1f', CFS: '#2733ff', PRIORITY: '#ff7cc4', MLFQ: '#8a2be2'
};

export const summaryMetrics = [
  { key: 'waiting', better: 'low', title: 'Average waiting time', unit: 'CPU units', description: 'Time spent ready across completed processes.' },
  { key: 'turnaround', better: 'low', title: 'Average turnaround', unit: 'CPU units', description: 'Time from arrival to completion.' },
  { key: 'response', better: 'low', title: 'Average first response', unit: 'CPU units', description: 'Time from arrival to first CPU dispatch.' },
  { key: 'worstWait', better: 'low', title: 'Longest process wait', unit: 'CPU units', description: 'The largest ready-queue wait in each run.' },
  { key: 'utilization', better: 'high', title: 'CPU utilization', unit: '%', max: 100, description: 'Share of elapsed time spent running work.' },
  { key: 'throughput', better: 'high', title: 'Throughput', unit: 'jobs / CPU unit', description: 'Completed processes per elapsed CPU unit.' },
  { key: 'switches', better: 'low', title: 'Context switches', unit: 'switches', description: 'Changes between different PIDs on consecutive busy dispatches.' },
  { key: 'fairness', better: 'high', title: 'Jain fairness index', unit: 'index', max: 1, description: 'Equality of observed CPU service shares over process lifetimes.' },
  { key: 'overhead', better: 'low', title: 'Switch overhead', unit: 'CPU units', description: 'Time spent saving and restoring contexts. Zero unless a switch cost is set.' }
];

export const processMetrics = [
  { key: 'waiting', title: 'Wait by process', unit: 'CPU units', description: 'Ready-queue wait, excluding I/O.' },
  { key: 'response', title: 'First response by process', unit: 'CPU units', description: 'Delay before each process first runs.' },
  { key: 'turnaround', title: 'Turnaround by process', unit: 'CPU units', description: 'Elapsed time from arrival through completion.' },
  { key: 'slowdown', title: 'Slowdown by process', unit: '×', description: 'Turnaround divided by CPU burst plus configured I/O duration.' },
  { key: 'dispatches', title: 'Dispatches by process', unit: 'dispatches', description: 'Number of times each process gets the CPU, including repeat slices.' }
];

export function summarize(run) {
  return { ...run.metrics, worstWait: Math.max(0, ...run.processes.map(p => p.waiting)) };
}

export function processComparison(runs, pid) {
  const byPid = new Map();
  for (const run of runs) {
    for (const process of run.processes) {
      if (pid !== 'all' && String(process.pid) !== String(pid)) continue;
      if (!byPid.has(process.pid)) {
        byPid.set(process.pid, { pid: `P${process.pid}`, name: process.name });
      }
      byPid.get(process.pid)[run.algorithm] = {
        ...process, slowdown: process.turnaround / (process.burst + process.ioTime)
      };
    }
  }
  return [...byPid.values()];
}

export function completionCurve(runs) {
  const times = new Set([0]);
  for (const run of runs) {
    times.add(run.time);
    for (const process of run.processes) times.add(process.completion);
  }
  return [...times].sort((a, b) => a - b).map(time => ({
    time,
    ...Object.fromEntries(runs.map(run => [
      run.algorithm, run.processes.filter(process => process.completion <= time).length
    ]))
  }));
}
