import http from 'node:http';
import {createApp} from  './app.js';
import { connectDB, disconnectDb } from './config/db.js';
import {env} from './config/env.js'


async function start(){
    await connectDB();

    const server = http.createServer(createApp());
    server.listen(env.port,()=>{
        console.log(`API running at http://localhost:${env.port}`);
    })


    async function shutdown(){
        server.close()
        await disconnectDb();
        process.exit(0);
    }

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

}

start().catch((err)=>{
        console.error('Could not start the server:', err.message);
    process.exit(1);
})