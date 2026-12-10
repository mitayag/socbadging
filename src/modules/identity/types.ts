export type Role = "ADMIN" | "FACULTY" | "STAFF" | "STUDENT";

export type Actor = {
  id: string;
  name: string;
  email: string;
  role: Role;
  mustChangePassword?: boolean;
};
