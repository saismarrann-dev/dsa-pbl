#include "process.h"

const char *process_state_name(ProcessState state) {
    static const char *const names[] = {"NEW", "READY", "RUNNING", "BLOCKED", "COMPLETED"};
    return names[state];
}
