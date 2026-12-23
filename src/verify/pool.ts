/** Spreads numbered jobs over child processes that run the same script. Each job is seeded, so order never matters. */
import { fork } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";

export const isPoolWorker = process.argv.includes("--worker");

/** Worker side: runs the job with the given number whenever the parent asks. */
export function serveJobs<T>(run: (index: number) => T): void {
  process.on("message", (index: number) => {
    process.send!({ index, result: run(index) });
  });
}

/** Parent side: runs jobs 0 to `count - 1` and returns their results in order. */
export function runJobs<T>(scriptUrl: string, count: number): Promise<T[]> {
  const results: T[] = new Array(count);
  let next = 0;
  let done = 0;
  if (count === 0) return Promise.resolve(results);
  return new Promise((resolve, reject) => {
    const workers = Array.from({ length: Math.min(availableParallelism(), count) }, () =>
      fork(fileURLToPath(scriptUrl), ["--worker", ...process.argv.slice(2)])
    );
    const fail = (err: Error): void => {
      for (const w of workers) w.kill();
      reject(err);
    };
    for (const worker of workers) {
      const dispatch = (): void => {
        if (next < count) worker.send(next++);
        else worker.disconnect();
      };
      worker.on("message", (msg: { index: number; result: T }) => {
        results[msg.index] = msg.result;
        if (++done === count) resolve(results);
        dispatch();
      });
      worker.on("error", fail);
      worker.on("exit", (code) => {
        if (code !== 0) fail(new Error(`Worker exited with code ${code}`));
      });
      dispatch();
    }
  });
}
