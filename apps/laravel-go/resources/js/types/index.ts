export type SharedProps = {
    user: { id: number; name: string } | null;
    [key: string]: unknown;
};
