export type DesktopPathOptions = {
    allowedCDriveRoots?: string[];
    defaultRoot?: string;
};
export declare function defaultAllowedCDriveRoots(): string[];
export declare function desktopDriveLetter(target: string): string;
export declare function assertDesktopPathAllowed(target: string, allowedCDriveRoots?: string[]): void;
export declare function assertResolvedDesktopPathAllowed(target: string, allowedCDriveRoots?: string[]): Promise<void>;
export declare function availableDesktopDrives(allowedCDriveRoots?: string[]): Promise<Array<{
    drive: string;
    path: string;
    restricted: boolean;
    allowedPaths?: string[];
}>>;
export declare function desktopWorkspaceRoot(environment?: NodeJS.ProcessEnv, allowedCDriveRoots?: string[]): Promise<string>;
export declare function resolveDesktopPath(input: unknown, environment?: NodeJS.ProcessEnv, options?: DesktopPathOptions): Promise<string>;
