import type { Role } from "@/models/User";
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface User {
    companyId: string;
    role: Role;
  }

  interface Session {
    user: {
      userId: string;
      companyId: string;
      role: Role;
    } & DefaultSession["user"];
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    userId: string;
    companyId: string;
    role: Role;
  }
}
