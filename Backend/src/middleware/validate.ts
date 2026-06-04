import type { Request, Response, NextFunction } from 'express';

function requireFields(fields: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const missing = fields.filter((f) => req.body[f] === undefined || req.body[f] === '');
    if (missing.length) {
      res.status(400).json({ error: `Missing fields: ${missing.join(', ')}` });
      return;
    }
    next();
  };
}

export { requireFields };
