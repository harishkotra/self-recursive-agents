require('dotenv').config();
const { Langfuse } = require('langfuse');
const ollama = require('ollama').default;

const langfuse = new Langfuse({
    secretKey: process.env.LANGFUSE_SECRET_KEY,
    publicKey: process.env.LANGFUSE_PUBLIC_KEY,
    baseUrl: process.env.LANGFUSE_HOST,
    // Suppress SDK internal logging for missing prompts to keep console clean
    logging: false,
    logger: { warn: () => { }, error: () => { }, info: () => { }, debug: () => { } }
});

// Models configuration (adjust if needed based on `ollama list`)
const MODELS = {
    PLANNER: 'llama3.2:latest', // using llama3.2 as available
    EXECUTOR: 'llama3.1:8b-instruct-q4_K_M',
    CRITIC: 'gemma3:12b',
    JUDGE: 'gpt-oss:20b'
};

const MAX_RETRIES = 5;

async function setupPrompts() {
    console.log("[Agent] Verifying Langfuse prompts...");
    const prompts = [
        {
            name: "planner-instructions",
            prompt: "You are a Research Planner. Break down the user query into a JSON array of specific research sub-tasks. Return ONLY the JSON array.",
            type: "text"
        },
        {
            name: "critic-rubric",
            prompt: "Analyze the draft for logic gaps and missing data.",
            type: "text"
        }
    ];

    const promptObjects = {};
    for (const p of prompts) {
        try {
            promptObjects[p.name] = await langfuse.getPrompt(p.name);
        } catch (e) {
            console.log(`[Agent] Prompt '${p.name}' not found. Creating it...`);
            promptObjects[p.name] = await langfuse.createPrompt({
                name: p.name,
                prompt: p.prompt,
                type: p.type,
                config: { model: "model-name" },
                labels: ["production"] // Try to label as production
            });
        }
    }
    return promptObjects;
}

// Export the main logic
async function runAgent(query, logger = console.log) {
    const prompts = await setupPrompts();

    // 1. Initialize & Trace
    const trace = langfuse.trace({
        name: "Recursive-Research-Agent",
        metadata: {
            agent: "Self-Refining",
            version: "1.0",
            query: query
        }
    });

    logger(`[Langfuse] Trace Started. Trace ID: ${trace.id}`);
    logger(`[Agent] View trace at: ${process.env.LANGFUSE_HOST}/project/${process.env.LANGFUSE_PUBLIC_KEY}/traces/${trace.id} (approx URL)`);
    logger(`[Agent] Goal: ${query}`);

    try {
        // 2. Planning Phase
        const planSpan = trace.span({ name: "Planner" });

        let plannerPromptText = "You are a Research Planner. Break down the user query into a JSON array of specific research sub-tasks. Return ONLY the JSON array.";
        if (prompts["planner-instructions"]) {
            plannerPromptText = prompts["planner-instructions"].compile({ context: "Research Planning" });
        }

        const planningResponse = await ollama.chat({
            model: MODELS.PLANNER,
            messages: [
                { role: 'system', content: plannerPromptText },
                { role: 'user', content: query }
            ],
            format: 'json'
        });

        const tasks = JSON.parse(planningResponse.message.content);

        planSpan.generation({
            name: "Planner-Llama3",
            model: MODELS.PLANNER,
            input: [{ role: 'system', content: plannerPromptText }, { role: 'user', content: query }],
            output: planningResponse.message
        });
        planSpan.end();

        logger(`[Agent] Plan Created with ${tasks.length || Object.keys(tasks).length} items.`);

        // 3. Execution Loop
        let currentReport = "";
        let feedback = "";
        let attempt = 0;
        let score = 0.0;

        while (attempt < MAX_RETRIES && score < 0.9) {
            attempt++;
            logger(`\n[Agent] --- Iteration ${attempt} ---`);

            const loopSpan = trace.span({
                name: `Refinement_Loop_V${attempt}`,
                metadata: { attempt, currentScore: score }
            });

            // A. Executor (Mistral)
            logger("[Agent] Executor running...");
            const executorInput = `Tasks: ${JSON.stringify(tasks)}\nPrevious Report: ${currentReport}\nCritic Feedback: ${feedback}\nDraft a comprehensive report.`;

            const executorResponse = await ollama.chat({
                model: MODELS.EXECUTOR,
                messages: [{ role: 'user', content: executorInput }]
            });

            currentReport = executorResponse.message.content;

            loopSpan.generation({
                name: "Executor-Mistral",
                model: MODELS.EXECUTOR,
                input: executorInput,
                output: executorResponse.message,
                parentObservationId: loopSpan.id
            });

            // B. Critic
            logger("[Agent] Critic running...");
            let rubricText = "Analyze the draft for logic gaps and missing data.";
            if (prompts["critic-rubric"]) {
                rubricText = prompts["critic-rubric"].compile({ context: "Academic Research" });
            }

            const criticInput = `Rubric: ${rubricText}\nDraft Report: ${currentReport}\nProvide specific feedback.`;
            const criticResponse = await ollama.chat({
                model: MODELS.CRITIC,
                messages: [{ role: 'user', content: criticInput }]
            });

            feedback = criticResponse.message.content;

            loopSpan.generation({
                name: "Critic-Phi4",
                model: MODELS.CRITIC,
                input: criticInput,
                output: criticResponse.message,
                parentObservationId: loopSpan.id
            });

            // C. Judge (Llama-3)
            logger("[Agent] Judge running...");
            const judgeInput = `Critique: ${feedback}\nReport: ${currentReport}\nProvide evaluation in JSON: {"score": 0.0 to 1.0, "reasoning": "..."}`;

            const judgeResponse = await ollama.chat({
                model: MODELS.JUDGE,
                messages: [{ role: 'user', content: judgeInput }],
                format: 'json'
            });

            const judgment = JSON.parse(judgeResponse.message.content);
            score = judgment.score;

            logger(`[Agent] Judge Score: ${score}. Reasoning: ${judgment.reasoning}`);

            // Send score to Langfuse
            await langfuse.score({
                traceId: trace.id,
                observationId: loopSpan.id,
                name: "quality-gate",
                value: score,
                comment: judgment.reasoning
            });

            loopSpan.end();

            if (score >= 0.9) {
                logger("[Agent] Quality Gate Passed!");
                break;
            } else {
                logger("[Agent] Score below 0.9, refining...");
            }
        }

        logger("\n[Agent] Final Report Generation Compelte.");
        return currentReport;

    } catch (error) {
        logger(`[Agent] Detailed error: ${error.message}`);
        trace.update({ level: "ERROR", statusMessage: error.message });
        throw error;
    } finally {
        await langfuse.shutdownAsync();
    }
}

module.exports = { runAgent };
