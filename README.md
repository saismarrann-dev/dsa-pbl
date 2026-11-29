# KernelX Pro

KernelX Pro is a single-CPU scheduling simulator built for a Data Structures and Algorithms lab. The C engine implements FCFS, non-preemptive SJF, Round Robin, CFS-inspired weighted scheduling, non-preemptive Priority with Aging, and a three-level Multilevel Feedback Queue, with an optional context-switch cost. A separate C module simulates the workload on up to four cores. The dashboard shows live process state, policy-specific ready structures, a CPU timeline, and 15 comparative charts.

## Run locally

Install Node.js 20.19+ or 22.12+, npm, Make, and a C11 compiler such as Clang or GCC. On macOS, the Xcode Command Line Tools supply Make and Clang. On Windows, use a Linux environment such as WSL.

From the extracted project directory:

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The Express API uses port 3001 by default. Set the `PORT` environment variable to change the API port if it is in use. The dashboard starts with a five-process sample workload.

To build and serve the production bundle locally:

```sh
npm run build
npm start
```

Open [http://127.0.0.1:3001](http://127.0.0.1:3001). Press Ctrl+C to stop the server. The application keeps simulation state in memory while the server is running. All tabs connected to the same server share that state.

## Lab demonstration

1. Open **Overview** in CFS mode and look at the sample tree. Change the quantum before starting if you want to demonstrate shorter slices.
2. Add a zero-arrival process to see it enter the runnable tree. Open **Scheduler Inspector** and use **Previous frame**, **Next frame**, or **Play replay** to inspect the latest mutation. A future arrival enters the tree when the clock reaches its timestamp.
3. Press **Step forward** to advance one CPU unit, or jump to the next arrival or wake-up if the CPU is idle. Press **Step back** while paused or after completion to restore the previous step, including the timeline and ready structures. **Start**, **Pause**, and **Resume** control automatic playback. **Reset** rewinds the clock and keeps the workload and configuration.
4. Open **CPU Timeline** and inspect a dispatch by hovering, focusing, or clicking. For a guaranteed idle stretch, clear the workload and create a process with arrival time 3.
5. Open **Performance** to compare five fresh C runs automatically. Inspect eight workload metrics, five per-process metrics, completion curves, and CPU busy/idle time. Filter policies and processes or export comparison rows as CSV. The live simulation clock stays where it is.
6. Use the pencil in **Overview → Process workload** to edit inputs. Saving after a run starts requires **Save & rewind**, which reruns from time zero on your next Start. Load the **CPU convoy**, **Interactive & I/O**, or **Priority aging** preset to study a specific case.
7. In **Data Structure Lab**, **Live** shows the current simulation and **Example** loads sample entries for the selected structure. In **Sandbox**, insert tree keys `(0, 1)`, `(0, 2)`, and `(0, 3)` to trigger a left rotation. Insert P1 and P18 into the hash table to demonstrate a collision. In the circular queue, enqueue and dequeue repeatedly to watch the front slot wrap around.

8. Open **Process Lifecycle** to watch tokens move through the five-state model (New, Ready, Running, Blocked, Exit). The kernel event log explains every dispatch with the policy's ranking of the ready set, and **Show your work** derives turnaround, waiting, response, utilization, and Jain fairness from raw timestamps.
9. On **CPU Timeline**, the process state lanes show what every process was doing at each moment. Striped (ready) time is exactly the waiting time. The charts below show ready-queue length and the policy's own key over time: the CFS virtual-runtime race, aging under Priority, or remaining burst.
10. **Scheduler Inspector → Why this process next?** ranks the current ready set by the policy key and explains ties. **Performance → Same jobs, different schedules** draws all six policies' CPU timelines on one axis.
11. Choose **Multilevel Feedback Queue** to watch processes sink through levels with slices q, 2q, and 4q, get preempted by higher queues, and return to the top at each 40-unit priority boost. Set **Switch cost** above zero to charge CPU time for every context switch; the Gantt chart shows these as CS blocks and utilization drops accordingly.
12. On **Process Lifecycle**, try the **predict the next dispatch** exercise. The engine grades each guess and shows its ranking.
13. Open **Multi-core** to run the workload on 1–4 cores with per-core run queues. Turn on load balancing or work stealing and compare makespan, speedup, migrations, and load imbalance. The Cytoscape **migration graph** replays the run with cores as hubs: processes move between cores, and each migration, steal, or wake-up on another core thickens the edge between them.
14. Open **Mission Control → Process orbit**. The CPU core is a star; ready processes orbit it on rings ordered by the engine's dispatch rank (inner ring runs next), blocked processes drift to the red I/O belt, and finished ones rise into the halo. Use the player to replay or scrub the run from the C engine trace, and turn on **Sound** to hear each process's note while it holds the CPU: Round Robin plays a fast arpeggio, FCFS long held notes. **Waiting skyline** shows every process's timeline as a 3D street where waiting time rises into towers, so starvation and the convoy effect stand out. **Rail network** draws the lifecycle as a transit map; each process is a train that travels a line whenever the engine reports that event. Tick **Cinematic camera** on the orbit to let engine events direct the camera (close on the core for dispatches, the I/O belt for blocks, the halo for exits); **Edit shots** opens Theatre.js Studio to reframe each shot, and your edits are saved in the browser.

**Overview** shows the complete workload and CPU activity. **Scheduler Inspector** shows the active policy’s internal ready structure, the next candidate, and available counters. The inspector includes balancing replay for CFS.

## Architecture

```mermaid
flowchart TD
  A["React dashboard"] -->|"REST and JSON"| B["Express API"]
  B -->|"One JSON command per line"| C["Persistent C process"]
  C -->|"State snapshots and metrics"| B
  C --> D["Scheduler and simulation clock"]
  D --> E["Ready structures"]
  D --> F["Arrival and wake-up heap"]
  D --> G["PID hash table"]
  C --> H["Standalone lab structures"]
```

`client/src` contains the five dashboard pages and their visualizers. `server` contains the REST routes, validation, subprocess bridge, and playback timer. `engine/include` and `engine/src` contain the C data structures, scheduler, metrics, and JSON protocol. `tests` contains the C unit tests and Node API integration tests.

The server serializes commands over stdin and pairs each reply with its request in FIFO order. React renders engine snapshots. The tree snapshots contain in-order nodes with actual child IDs, color, and virtual runtime, including intermediate states before balancing completes. The browser computes screen coordinates for those nodes.

## Scheduling and data structures

| Structure | Application | Main costs |
| --- | --- | --- |
| Red-Black Tree | CFS ready set ordered by virtual runtime, then PID | Insert, delete, search, and minimum lookup O(log n). Traversal and validation O(n). |
| Binary min heap | SJF ready set and future arrival/wake-up events | Insert and extract O(log n). Peek O(1). |
| Separate-chaining hash table | Find unique process records by PID | Expected O(1) at a bounded load factor with a well-distributed workload. Worst-case O(n). |
| Linked FIFO queue | FCFS ready set | Enqueue, dequeue, and peek O(1). Traversal O(n). |
| Array circular queue | Round Robin ready set | Enqueue, dequeue, and peek O(1). Traversal O(n). |
| Three circular queues | MLFQ levels with slices q, 2q, 4q | Enqueue and dequeue O(1) per level. |
| Bounded ready-set scan | Priority with Aging | O(n) per dispatch. The inspector orders its separate display snapshot in O(n²) using insertion sort. |

FCFS and SJF keep the CPU until the current CPU phase finishes or the process blocks. SJF chooses the shortest remaining CPU burst among available jobs. RR admits arrivals and wake-ups at the slice boundary before requeueing the interrupted process. Equal-time arrivals enter in workload order. Equal SJF keys use ready-entry order, then PID. All five algorithms use the same event heap.

CFS chooses the lowest virtual runtime. It uses fixed-point arithmetic for `execution × 1024 / weight`. Newly ready tasks are placed at or above the current virtual-runtime floor. Weight directly controls fair scheduling. This is one simplified fair scheduling policy inspired by classic CFS.

Priority with Aging selects the lowest effective value, computed as base priority minus one per five units of the current ready wait. Equal values use ready-entry order. It dispatches only when the CPU is free, so waiting processes can improve their rank without interrupting a running CPU phase.

The simulator supports up to 32 processes. Names are limited to 64 UTF-8 bytes, CPU bursts to 256 time units, and the quantum to 1–64 units. Each process may define one optional I/O block and wake-up. Context switches count consecutive dispatches of different processes, with the count restarting across an idle gap. Execution and trace storage are bounded by workload limits. The most recent tree trace stores up to 100 frames, including its final tree.

## API reference

| Method | Path | Purpose |
| --- | --- | --- |
| GET, POST | `/api/processes` | List or add processes |
| PUT, DELETE | `/api/processes/:pid` | Replace process inputs or delete from a fresh workload. Send `rewind: true` to edit after execution begins. |
| POST | `/api/simulation/start`, `pause`, `resume`, `step`, `back`, `reset` | Control execution |
| POST | `/api/simulation/algorithm` | Configure `algorithm` and optional `quantum` |
| POST | `/api/simulation/sample`, `clear`, `workload` | Load the sample, clear the workload, or load a named `preset` |
| GET | `/api/simulation/state`, `tree`, `statistics`, `comparison` | Inspect engine results |
| POST | `/api/simulation/predict` | Grade a guess (`{ pid }`) of the next dispatch; the engine runs a copy forward to the real answer |
| POST | `/api/simulation/multicore` | Run the workload on `cores` (1–4) with optional `balance` interval and work `steal` |
| GET | `/api/simulation/trace` | Step-by-step replay of the workload under the live policy (per-step process states, keys, and dispatches) |
| GET, POST | `/api/lab` | Read or change the separate lab structures |
| GET | `/api/lab/example/:algorithm` | Read a sample workload for a policy |

```sh
curl -X POST http://127.0.0.1:3001/api/processes \
  -H 'Content-Type: application/json' \
  -d '{"pid":120,"name":"Compile task","arrival":2,"burst":8,"weight":1024}'
```

## Verification

```sh
make test-structures
npm test
npm run build
```

The C tests exercise sorted and mixed tree mutations, duplicate virtual runtimes, both rotations, recoloring, red-leaf and black/root deletions, invariant checks, heap ties, hash collisions, circular wraparound, idle periods, I/O, weighted scheduling, and all five policies on a common workload. The API integration tests dispatch in-process HTTP requests through Express and communicate with the real child process. They cover input validation, engine state, tree snapshots, comparison isolation, sandbox mutations, and timed playback.

See [PROJECT_REPORT.md](PROJECT_REPORT.md) for the short submission report, metric formulas, and test results.
