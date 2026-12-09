<div align="center">

# ⚙️ KernelX Pro

### Watch a CPU scheduler think.

A CPU scheduling simulator with a C engine and a live React dashboard.<br>
Six scheduling policies, hand-written data structures, and a multicore engine where every core runs on its own POSIX thread.

<br>

![C11](https://img.shields.io/badge/engine-C11-00599C?style=for-the-badge&logo=c&logoColor=white)
![pthreads](https://img.shields.io/badge/multicore-pthreads-6E4C13?style=for-the-badge)
![React](https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-222222?style=for-the-badge&logo=express&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-3D-000000?style=for-the-badge&logo=threedotjs&logoColor=white)

[**Quick start**](#-quick-start) ·
[**Tour**](#-a-tour-of-the-dashboard) ·
[**Multicore**](#-multicore-real-threads) ·
[**Data structures**](#-data-structures) ·
[**Architecture**](#-architecture) ·
[**API**](#-api-reference) ·
[**Tests**](#-verification)

</div>

---

## ✨ Highlights

<table>
<tr>
<td width="50%" valign="top">

**🧠 Six schedulers, one engine**<br>
FCFS, SJF, Round Robin, a CFS-inspired weighted scheduler, Priority with Aging, and a three-level Multilevel Feedback Queue, with an optional context-switch cost.

</td>
<td width="50%" valign="top">

**🌳 Data structures you can watch**<br>
A Red-Black Tree, a binary min-heap, a chained hash table, a linked queue and a circular queue, all written in C. You can replay every rotation and recolor frame by frame.

</td>
</tr>
<tr>
<td valign="top">

**🧵 Real multicore**<br>
1–4 simulated cores, each running on a POSIX thread. The cores move in lockstep between barriers and take turns when stealing work, so every run is reproducible.

</td>
<td valign="top">

**🔬 What the threads really did**<br>
A wall-clock recording of every pthread: running, dispatching, waiting for its turn, waiting at the barrier, and which hardware CPU the OS put it on.

</td>
</tr>
<tr>
<td valign="top">

**⚔️ Scheduler duel**<br>
Race any two policies on the same jobs. Each side shows who's on the CPU, the ready queue in the engine's own order, and how long processes have waited so far, and a tug-of-war bar leans toward whoever is ahead.

</td>
<td valign="top">

**🪐 Mission Control**<br>
A 3D process orbit with sound and a cinematic camera, a waiting-time skyline, and a rail map of the process lifecycle. All of it is replayed from the engine's own trace.

</td>
</tr>
<tr>
<td valign="top">

**⏪ Step forward and back**<br>
Advance one CPU unit at a time, or rewind it. The timeline and the ready structures are restored with each step.

</td>
<td valign="top">

**📊 Head-to-head comparison**<br>
Each policy runs on a fresh copy of the same workload. Compare waiting, turnaround, response, utilization, throughput and Jain fairness, then export the results as CSV.

</td>
</tr>
</table>

---

## 🚀 Quick start

**You need** Node.js 20.19+ or 22.12+, npm, Make, and a C11 compiler with pthreads.

| Platform | Toolchain |
| --- | --- |
| 🍎 macOS | Xcode Command Line Tools (Make and Clang) |
| 🐧 Linux | `gcc` and `make` from your package manager |
| 🪟 Windows | WSL, or MinGW plus pthreads: `mingw-get install mingw32-pthreads-w32-dev` |

```sh
npm ci
npm run dev
```

Open **[http://127.0.0.1:5173](http://127.0.0.1:5173)**. You land on a home page where the engine schedules the sample workload live across four cores; **Open the dashboard** takes you into the workspace. Each page also has its own address, such as `#dashboard` or `#multicore`.

The Express API listens on port **3001**; set `PORT` to change it. To build and serve the production bundle:

```sh
npm run build
npm start          # → http://127.0.0.1:3001
```

> [!NOTE]
> Simulation state lives in the server's memory while it runs. All browser tabs connected to the same server share one simulation.

> [!TIP]
> On Windows with MinGW, the engine loads `pthreadGC-3.dll` at runtime. Keep `C:\MinGW\bin` on your `PATH`.

---

## 🧭 A tour of the dashboard

| Page | What it shows |
| --- | --- |
| 🏠 **Overview** | The workload, live process states, CPU activity, and the active policy's ready structure |
| 🌳 **Scheduler Inspector** | The policy's internal structure, the next candidate and its counters, a frame-by-frame replay of Red-Black Tree balancing, and *Why this process next?* |
| 🔄 **Process Lifecycle** | Tokens moving through New → Ready → Running → Blocked → Exit, a kernel event log, *Show your work* metric derivations, and a *predict the next dispatch* quiz |
| 📈 **CPU Timeline** | Gantt chart, per-process state lanes, ready-queue length, and the policy's own key over time (the vruntime race, aging, remaining burst) |
| 🧵 **Multi-core** | Per-core timelines, speedup, migrations, steals, load imbalance, a Cytoscape migration graph, and a wall-clock recording of the engine's threads |
| 🏁 **Performance** | Every policy on the same jobs: metrics, completion curves, busy/idle time, and CSV export |
| ⚔️ **Scheduler Duel** | Two policies race on the same jobs on one clock, with live waiting totals and a winner |
| 🧪 **Data Structure Lab** | Sandboxes for the tree, heap, hash table and queues, separate from the live run |
| 🪐 **Mission Control** | Process orbit, waiting skyline and rail network, replayed from the engine trace |

<details>
<summary><b>🎓 Step-by-step lab demonstration</b> (click to expand)</summary>

<br>

1. **CFS tree.** Open **Overview** in CFS mode and look at the sample tree. Change the quantum before starting if you want to demonstrate shorter slices.
2. **Watch it balance.** Add a process that arrives at time 0, then open **Scheduler Inspector** and use **Previous frame**, **Next frame** or **Play replay** to step through the insertion. A process with a later arrival enters the tree when the clock reaches it.
3. **Drive the clock.** **Step forward** advances one CPU unit, or jumps to the next arrival or wake-up when the CPU is idle. **Step back** restores the previous step, including the timeline and ready structures. **Start**, **Pause** and **Resume** control automatic playback. **Reset** rewinds the clock and keeps the workload.
4. **Read the Gantt chart.** On **CPU Timeline**, hover over, focus or click a dispatch. For a guaranteed idle stretch, clear the workload and add a process that arrives at time 3.
5. **Compare policies.** **Performance** runs every policy on a fresh copy of the workload. Filter by policy or process, or export rows as CSV. The live clock doesn't move.
6. **Edit and preset.** Use the pencil in **Overview → Process workload** to edit inputs; editing after a run has started requires **Save & rewind**. Load the **CPU convoy**, **Interactive & I/O** or **Priority aging** preset to study a specific case.
7. **Data Structure Lab.** **Live** mirrors the simulation and **Example** loads sample entries. In **Sandbox**, insert tree keys `(0, 1)`, `(0, 2)`, `(0, 3)` to trigger a left rotation, insert P1 and P18 into the hash table to cause a collision, and enqueue and dequeue the circular queue until the front slot wraps around.
8. **Lifecycle.** **Process Lifecycle** moves tokens through the five-state model. The event log explains each dispatch with the policy's ranking of the ready set, and **Show your work** derives turnaround, waiting, response, utilization and Jain fairness from the raw timestamps.
9. **State lanes.** On **CPU Timeline**, the striped (ready) time is exactly the waiting time. The charts below show the CFS vruntime race, aging under Priority, or remaining burst.
10. **Why this process?** **Scheduler Inspector → Why this process next?** ranks the ready set by the policy key and explains ties. **Performance → Same jobs, different schedules** draws all six policies on one time axis.
11. **MLFQ and switch cost.** Choose **Multilevel Feedback Queue** to watch processes sink through levels with slices q, 2q and 4q, get preempted by higher queues, and return to the top at each 40-unit priority boost. Set **Switch cost** above zero to charge CPU time for every context switch. These show as CS blocks in the Gantt chart, and utilization drops.
12. **Predict.** On **Process Lifecycle**, guess the next dispatch. The engine grades your guess and shows its ranking.
13. **Multi-core.** Run the workload on 1–4 cores, turn on load balancing or work stealing, and compare makespan, speedup, migrations and load imbalance. The migration graph replays the run with cores as hubs; each migration, steal, or wake-up on another core thickens the edge between two cores.
14. **Mission Control.**
    - **Process orbit:** the CPU core is a star. Ready processes orbit it in dispatch-rank order (the inner ring runs next), blocked processes drift to the red I/O belt, and finished ones rise into the halo. Turn on **Sound** to hear each process while it holds the CPU: Round Robin plays a fast arpeggio, FCFS long held notes.
    - **Waiting skyline:** each process's timeline is a 3D street where waiting time rises into towers, so starvation and the convoy effect stand out.
    - **Rail network:** the lifecycle as a transit map, where each process is a train.
    - **Cinematic camera:** engine events direct the camera. **Edit shots** opens Theatre.js Studio to reframe each shot, and your edits are saved in the browser.

</details>

---

## 🧠 Scheduling policies

| Policy | Ready structure | Preemptive | Picks |
| --- | --- | :---: | --- |
| **FCFS** | Linked FIFO queue | — | The earliest ready process |
| **SJF** | Binary min-heap | — | The shortest remaining CPU burst; ties go to ready order, then PID |
| **Round Robin** | Array circular queue | ✅ | The next process in turn, for one quantum |
| **CFS-inspired** | Red-Black Tree | ✅ | The lowest virtual runtime: `execution × 1024 / weight` in fixed point |
| **Priority with Aging** | Bounded scan | — | The lowest effective priority: base priority minus 1 for every 5 units waiting |
| **MLFQ** | Three circular queues | ✅ | The highest non-empty level; slices are q, 2q and 4q, with a boost every 40 units |

<details>
<summary><b>Policy details</b></summary>

<br>

- **FCFS and SJF** keep the CPU until the current CPU phase finishes or the process blocks.
- **Round Robin** admits arrivals and wake-ups at the slice boundary before it requeues the interrupted process. Arrivals at the same time enter in workload order.
- **CFS** places newly ready tasks at or above the current virtual-runtime floor, so weight directly controls each task's share. It's a simplified policy inspired by Linux's classic CFS.
- **Priority with Aging** dispatches only when the CPU is free, so a waiting process can improve its rank without interrupting a running CPU phase.
- All policies share one arrival and wake-up event heap and one PID registry.
- **Context switches** count consecutive dispatches of different processes, and the count restarts after an idle gap. With a non-zero switch cost, each switch takes CPU time.

</details>

---

## 🧵 Multicore: real threads

The **Multi-core** page runs the workload on 1–4 cores. Each core has its own Round Robin run queue and **runs on its own POSIX thread** inside the C engine (`engine/src/smp.c`).

- **Placement:** new arrivals go to the least-loaded core.
- **Cache affinity:** a process that wakes up prefers the core it last ran on.
- **Load balancing:** a periodic balancer moves the most recently queued task from the busiest core to the idlest one.
- **Work stealing:** an idle core may take a task from the longest queue of a busy core.

```mermaid
sequenceDiagram
    autonumber
    participant C0 as Core 0 thread
    participant C1 as Core 1 thread
    participant B as Barrier
    Note over C0,C1: Dispatch phase: cores take turns (mutex + condition variable)
    C0->>C0: pick the next task, or steal one
    C1->>C1: pick the next task, or steal one
    C0->>B: arrive
    C1->>B: arrive (last): record events, sample queues, skip idle time
    Note over C0,C1: Execute phase: fully parallel, no locks
    par
        C0->>C0: run 1 unit, then complete, block or preempt
    and
        C1->>C1: run 1 unit, then complete, block or preempt
    end
    C0->>B: arrive
    C1->>B: arrive (last): advance the clock, admit, balance
```

**Why it's safe and reproducible**

| Phase | Shared state touched | Synchronization |
| --- | --- | --- |
| **Execute** | None: each core touches only its own queue, task and timeline | Runs in parallel, no locks needed |
| **Dispatch** | Other cores' queues (work stealing) | Cores take turns in core order using a mutex and condition variable |
| **Bookkeeping** | Event log, clock, arrivals, balancer | Done by the last thread to reach the barrier, while the others wait |

Each thread also records **what it did in real wall-clock time**: waiting for its turn, dispatching, running, waiting at the barrier, or bookkeeping, and which hardware CPU the OS ran it on. **Multi-core → What the threads really did** draws this recording like a profiler. **Record again** reruns the same schedule to capture fresh timings: the schedule never changes, but the timings do.

Each core writes its events to its own buffer, and the buffers are merged in core order. The same workload therefore produces the **same schedule on every run**, whatever order the OS runs the threads in. The C tests check this with repeated runs, and the threaded engine reproduces the original single-threaded engine's output exactly. The API response reports `threads` (one per core) and `hostCpus` (CPUs on the machine).

> [!NOTE]
> Each core does very little work per time unit, so most of the threads' time goes to waiting at barriers. The threads exist to demonstrate real multicore scheduling, not to speed up the simulation.

---

## 🌳 Data structures

| Structure | Used for | Cost |
| --- | --- | --- |
| 🌳 **Red-Black Tree** | CFS ready set, keyed by (vruntime, PID) | Insert, delete, search, min: **O(log n)** · traverse, validate: O(n) |
| ⛰️ **Binary min-heap** | SJF ready set; future arrival and wake-up events | Insert, extract: **O(log n)** · peek: O(1) |
| #️⃣ **Chained hash table** | Look up processes by PID | **O(1)** expected at a bounded load factor · O(n) worst case |
| ➡️ **Linked FIFO queue** | FCFS ready set | Enqueue, dequeue, peek: **O(1)** |
| 🔁 **Array circular queue** | Round Robin ready set, per-core run queues | Enqueue, dequeue, peek: **O(1)** |
| 🪜 **Three circular queues** | MLFQ levels | **O(1)** per level |
| 🔍 **Bounded scan** | Priority with Aging | **O(n)** per dispatch |

The Red-Black Tree validator checks the black root and sentinel, ordering bounds, parent links, red–red edges, and equal black height. Tree snapshots include the intermediate states during balancing, so the UI can replay each rotation and recolor.

---

## 🏗️ Architecture

```mermaid
flowchart LR
  subgraph Browser
    A["⚛️ React dashboard<br/>D3 · Recharts · Three.js · Pixi · Cytoscape"]
  end
  subgraph Node
    B["🚂 Express API<br/>validation · playback timer"]
  end
  subgraph Engine["C engine (one persistent process)"]
    C["📡 JSON protocol"]
    D["⏱️ Scheduler + clock"]
    E["🌳 Ready structures"]
    F["⛰️ Event heap"]
    G["#️⃣ PID hash table"]
    H["🧵 SMP engine<br/>one pthread per core"]
    I["🧪 Lab structures"]
  end
  A -- "REST / JSON" --> B
  B -- "one JSON command per line (stdin)" --> C
  C -- "snapshots and metrics (stdout)" --> B
  C --> D --> E & F & G
  C --> H
  C --> I
```

The server sends commands to the engine over stdin, one per line, and pairs each reply with its request in FIFO order. The engine computes everything; React only renders its snapshots, and the browser only computes screen positions.

```text
dsa-pbl/
├── engine/
│   ├── include/        headers: rbtree, minheap, hashtable, queue, scheduler, smp …
│   └── src/            C data structures, schedulers, metrics, SMP engine, JSON protocol
├── server/             Express routes, validation, subprocess bridge, playback timer
├── client/src/
│   ├── pages/          Landing, Overview, Inspector, Lifecycle, Timeline, Multi-core, Performance, Duel, Lab, Mission Control
│   └── visualizers/    tree, orbit, skyline, rail network, migration graph, thread view, pipelines …
└── tests/              C unit tests and Node API integration tests
```

### Limits

| | |
| --- | --- |
| Processes | up to **32** |
| CPU burst | up to **256** units |
| Quantum | **1–64** units |
| Cores | **1–4** |
| Names | up to 64 UTF-8 bytes |
| I/O | one optional block and wake-up per process |
| Tree trace | the latest **100** frames |

---

## 📡 API reference

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` `POST` | `/api/processes` | List or add processes |
| `PUT` `DELETE` | `/api/processes/:pid` | Replace or delete a process; send `rewind: true` to edit after execution has started |
| `POST` | `/api/simulation/start` · `pause` · `resume` · `step` · `back` · `reset` | Control execution |
| `POST` | `/api/simulation/algorithm` | Set `algorithm` and, optionally, `quantum` |
| `POST` | `/api/simulation/sample` · `clear` · `workload` | Load the sample, clear the workload, or load a named `preset` |
| `GET` | `/api/simulation/state` · `tree` · `statistics` · `comparison` | Inspect engine results |
| `POST` | `/api/simulation/predict` | Grade a `{ pid }` guess for the next dispatch |
| `POST` | `/api/simulation/multicore` | Run on `cores` (1–4) with an optional `balance` interval and work `steal`; the reply includes `threadTrace` |
| `GET` | `/api/simulation/trace` | Step-by-step replay under the live policy, or under any policy with `?algorithm=SJF` |
| `GET` `POST` | `/api/lab` | Read or change the lab structures |
| `GET` | `/api/lab/example/:algorithm` | A sample workload for a policy |

```sh
# Add a process
curl -X POST http://127.0.0.1:3001/api/processes \
  -H 'Content-Type: application/json' \
  -d '{"pid":120,"name":"Compile task","arrival":2,"burst":8,"weight":1024}'

# Run it on four threaded cores with balancing and stealing
curl -X POST http://127.0.0.1:3001/api/simulation/multicore \
  -H 'Content-Type: application/json' \
  -d '{"cores":4,"balance":4,"steal":true}'
```

---

## ✅ Verification

```sh
make test-structures   # data structure tests only
npm test               # C engine tests + engine build + API integration tests
npm run build          # production bundle
```

| Suite | Covers |
| --- | --- |
| **C structures** | Sorted and mixed tree mutations, duplicate vruntimes, both rotations, recoloring, red-leaf and black/root deletions, invariant checks, heap ties, hash collisions, circular wraparound |
| **C schedulers** | All six policies on a common workload, idle periods, I/O, weights, MLFQ demotion and boosts, switch cost, dispatch ranking |
| **C multicore** | Speedup on 1/2/4 cores, stealing and balancing, one thread per core, the same schedule on repeated threaded runs, per-thread wall-clock spans |
| **API integration** | In-process HTTP through Express against the real C child process: validation, state, tree snapshots, comparison isolation, sandbox, playback, prediction, multicore, thread traces, and per-policy traces whose ready time matches each policy's waiting time |

📄 See **[PROJECT_REPORT.md](PROJECT_REPORT.md)** for the submission report, metric formulas, and sample results.

<div align="center">
<br>
<sub>Built for a Data Structures and Algorithms lab · C11 · pthreads · React · Express</sub>
</div>
