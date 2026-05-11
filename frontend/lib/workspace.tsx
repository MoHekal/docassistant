"use client";
import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { workspaces as wsApi } from "./api";

interface WorkspaceCtx {
  workspaces: any[]; current: any | null;
  setCurrent(ws: any): void;
  setWorkspaces: React.Dispatch<React.SetStateAction<any[]>>;
  refresh(): void;
}
const WorkspaceContext = createContext<WorkspaceCtx>({
  workspaces: [], current: null,
  setCurrent: ()=>{}, setWorkspaces: ()=>{}, refresh: ()=>{}
});

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [workspaceList, setWorkspaceList] = useState<any[]>([]);
  const [current, setCurrent] = useState<any>(null);

  const refresh = () => {
    const mockList = [{ id: "ws-1", name: "Default Workspace", plan: "enterprise", settings: { description: "Demo workspace" } }];
    setWorkspaceList(mockList);
    if (!current) setCurrent(mockList[0]);
  };

  useEffect(() => { refresh(); }, []);

  return (
    <WorkspaceContext.Provider value={{ workspaces: workspaceList, current, setCurrent, setWorkspaces: setWorkspaceList, refresh }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export const useWorkspace = () => useContext(WorkspaceContext);
