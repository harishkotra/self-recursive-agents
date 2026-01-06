const express = require('express');
const { runAgent } = require('./index');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(express.static(path.join(__dirname, 'public')));

app.get('/stream', async (req, res) => {
    const query = req.query.query;
    if (!query) {
        return res.status(400).send('Query parameter requested');
    }

    // Set headers for SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const logger = (msg) => {
        // Send log message to client
        res.write(`data: ${JSON.stringify({ type: 'log', message: msg })}\n\n`);
    };

    try {
        const report = await runAgent(query, logger);
        // Send final report
        res.write(`data: ${JSON.stringify({ type: 'report', content: report })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
    } catch (error) {
        res.write(`data: ${JSON.stringify({ type: 'error', message: error.message })}\n\n`);
    } finally {
        res.end();
    }
});

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
