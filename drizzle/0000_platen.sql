CREATE TABLE profiles (id TEXT PRIMARY KEY, name TEXT NOT NULL, avatar TEXT NOT NULL, updated INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE projects (id TEXT PRIMARY KEY, title TEXT NOT NULL, owner TEXT NOT NULL REFERENCES profiles(id), invite TEXT NOT NULL UNIQUE, rev INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL, stamp TEXT NOT NULL, modified INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE members (project TEXT NOT NULL REFERENCES projects(id), uid TEXT NOT NULL REFERENCES profiles(id), joined INTEGER NOT NULL, PRIMARY KEY(project,uid));
--> statement-breakpoint
CREATE INDEX memberships ON members(uid,project);
--> statement-breakpoint
CREATE TABLE edits (project TEXT NOT NULL REFERENCES projects(id), rev INTEGER NOT NULL, uid TEXT NOT NULL, stamp TEXT NOT NULL, payload TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(project,rev), UNIQUE(project,stamp));
--> statement-breakpoint
CREATE TABLE presence (project TEXT NOT NULL, uid TEXT NOT NULL, client TEXT NOT NULL, path TEXT NOT NULL, pos INTEGER NOT NULL, seen INTEGER NOT NULL, PRIMARY KEY(project,uid,client));
