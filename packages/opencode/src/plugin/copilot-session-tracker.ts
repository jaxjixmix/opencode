class CopilotSessionTracker {
  #done = false

  getInitiator(): "user" | "agent" {
    const result = this.#done ? "agent" : "user"
    if (!this.#done) {
      this.#done = true
    }
    return result
  }

  reset() {
    this.#done = false
  }
}

export const copilotSessionTracker = new CopilotSessionTracker()
