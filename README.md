# Recursive Self-Refining Research Agent 🧠🔄

## What is a Self-Recursive Agent?

Most AI agents act in a "single shot" i.e., you ask a question, and they give an answer. If the answer is hallucinated or incomplete, you're stuck with it.

A **Self-Recursive Agent** is different. It acts like a human writer with a boss. It creates a draft, critiques its own work, fixes the mistakes, and repeats this process until the work is "perfect" (based on a passing grade).

This project demonstrates this advanced workflow using a team of specialized AI models working together in a loop.

---

## How It Works

This agent follows a **Plan -> Execute -> Critique -> Refine** loop:

1.  **Planner**: Decomposes your complex research query into a list of specific sub-tasks.
2.  **Executor**: Writes the initial draft based on the plan.
3.  **Critic**: Reads the draft and the plan, then points out logic gaps, missing data, or weak arguments.
4.  **Judge**: Scores the report on a scale of 0.0 to 1.0. 
    - **Score < 0.9?** The feedback is sent back to the Executor to rewrite (Loop!).
    - **Score >= 0.9?** The quality gate is passed, and the Final Report is delivered.

We use **Langfuse** to visualize this entire "thinking" process as a graph, showing every loop and score.

---

## 🤖 The Model Team

We use **Ollama** to run local LLMs, assigning each role to the model best suited for it:

| Role | Model | Why? |
| :--- | :--- | :--- |
| **Planner** | `llama3.2:latest` | Great at logical reasoning and breaking down complex instructions. |
| **Executor** | `llama3.1:8b-instruct` | A strong generalist writer for generating detailed content. |
| **Critic** | `gemma3:12b` | excellent at critical analysis and finding nuances. |
| **Judge** | `gpt-oss:20b` | A larger, more rigorous model to act as the final quality gatekeeper. |

*(Note: You can swap these models in `index.js` to whatever you have installed locally via Ollama!)*

---

## 🚀 Getting Started

### 1. Prerequisites
- **Node.js** installed.
- **Ollama** installed and running (`ollama serve`).
- **Langfuse** account (for the beautiful agent graphs).

### 2. Install Models
Make sure you have the models pulled in Ollama:
```bash
ollama pull llama3.2
ollama pull llama3.1:8b-instruct-q4_K_M
ollama pull gemma3:12b
ollama pull gpt-oss:20b
```

### 3. Setup
Clone the repo and install dependencies:
```bash
npm install
```

Create a `.env` file with your Langfuse keys:
```env
LANGFUSE_SECRET_KEY=sk-lf-...
LANGFUSE_PUBLIC_KEY=pk-lf-...
LANGFUSE_HOST=https://cloud.langfuse.com
```

### 4. Run the UI
Start the web interface:
```bash
node server.js
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser.

![recursive-research-agents](https://github.com/user-attachments/assets/8a0f1182-04a5-419c-b241-a8df70d64450)

<img width="1200" height="2443" alt="1" src="https://github.com/user-attachments/assets/7fd0f944-c3f0-4193-b831-f582de207008" />
<img width="1200" height="2025" alt="2" src="https://github.com/user-attachments/assets/91dcf9bb-6205-49ce-982d-9710ea07d545" />

---

## 📊 Observability

When you run a research task, you can see the magic happening behind the scenes in Langfuse. It traces the execution path, showing you:
- How many loops it took to reach 0.9 score.
- What feedback the Critic gave in each round.
- The evolving drafts from the Executor.

---

## 📈 Insights from Langfuse Analytics

<img width="1279" height="1025" alt="image" src="https://github.com/user-attachments/assets/ac50a37a-673e-4496-9192-06e053e0793e" />


Looking at the real-world data from our runs (18 total judgments), we can see exactly why this recursive architecture is valuable:

1.  **The "First Draft" Problem (Mean Score: ~0.60)**:
    - The statistics show an average quality score of **0.60**. This confirms that "zero-shot" LLM outputs are often just "okay"—they answer the prompt but lack depth.
    - Without the refinement loop, you would be stuck with this mediocre output.

2.  **Eliminating Randomness**:
    - The **Distribution** histogram shows scores ranging from ~0.3 (poor) to ~0.9 (excellent).
    - A standard agent gives you a random result from this distribution. Some are good, some are bad.
    - Our **Self-Recursive Agent** forces the system to keep rerolling and refining until it hits the top percentile (the right side of the graph).

3.  **Rigorous Judging**:
    - The fact that the mean is 0.60 (and not 0.95) proves the **Judge** model (`gpt-oss:20b`) is working correctly. It is **not** a "yes-man." It critically evaluates drafts and sends them back for revision, ensuring only high-quality work passes the gate.
