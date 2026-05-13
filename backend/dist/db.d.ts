import sql from "mssql";
export declare function getPool(): Promise<sql.ConnectionPool>;
export declare function initDb(): Promise<void>;
