import { Role } from "@prisma/client";

// What the authenticate middleware attaches to every signed-in request
export interface AuthContext {
    userId: string;
    email: string;
    roles: Role[];
    accessToken: string;
}

declare global {
    namespace Express {
        interface Request {
            auth?: AuthContext;
        }
    }
}

export {};
