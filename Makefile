CC ?= cc
# Windows (MinGW): there is no `cc`, and gcc appends .exe to every program it links.
ifeq ($(OS),Windows_NT)
ifeq ($(origin CC),default)
CC = gcc
endif
EXE = .exe
endif
CFLAGS ?= -std=c11 -O2 -Wall -Wextra -Wpedantic -Werror
CPPFLAGS += -Iengine/include
COLLECTIONS = engine/src/rbtree.c engine/src/minheap.c engine/src/hashtable.c engine/src/queue.c engine/src/process.c
HEADERS = $(wildcard engine/include/*.h)
THREADS ?= -pthread
COLLECTION_TESTS = tests/test_main.c tests/rbtree_tests.c tests/collection_tests.c

.PHONY: test-structures
test-structures: build/test-structures$(EXE)
	./build/test-structures$(EXE)

build/test-structures$(EXE): $(COLLECTIONS) $(HEADERS) $(COLLECTION_TESTS) | build
	$(CC) $(CPPFLAGS) $(CFLAGS) $(COLLECTIONS) $(COLLECTION_TESTS) -o $@

build:
	mkdir -p build

SCHEDULER = $(COLLECTIONS) engine/src/scheduler.c engine/src/metrics.c engine/src/smp.c
TESTS = $(COLLECTION_TESTS) tests/scheduler_tests.c tests/smp_tests.c

.PHONY: test
test: build/test-engine$(EXE)
	./build/test-engine$(EXE)

build/test-engine$(EXE): $(SCHEDULER) $(HEADERS) $(TESTS) | build
	$(CC) $(CPPFLAGS) $(CFLAGS) -DTEST_SCHEDULER $(SCHEDULER) $(TESTS) $(THREADS) -o $@

.PHONY: engine
engine: build/kernelx-engine$(EXE)

build/kernelx-engine$(EXE): $(SCHEDULER) engine/src/main.c engine/src/json_protocol.c $(HEADERS) | build
	$(CC) $(CPPFLAGS) $(CFLAGS) $(SCHEDULER) engine/src/main.c engine/src/json_protocol.c $(THREADS) -o $@
