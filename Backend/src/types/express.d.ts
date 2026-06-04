import type { Server as SocketServer } from 'socket.io';

declare global {
  namespace Express {
    interface Request {
      user?: { id: string; email: string; jti?: string };
      deviceId?: string;
      io?: SocketServer;
    }
  }
}

export {};
