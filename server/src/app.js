import { authRouter } from './routes/auth.js';
import express from 'express'
import cors from 'cors'
import { env } from './config/env.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { matchesRouter } from './routes/matches.js';

export function createApp(){
    const app = express();
    app.set('trust proxy', 1); // use the address sent by Render's proxy

    app.use(cors({origin:env.clientOrigin}))
    app.use(express.json({ limit: '20kb' }));


    app.get('/api/health',(req,res)=>{
        res.json({status: 'ok'})
    })
    app.use('/api/auth', authRouter);
    app.use('/api/matches', matchesRouter);
    app.use(notFound);
    app.use(errorHandler);
    
  return app;
}

