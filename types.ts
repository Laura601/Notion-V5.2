/**
 * Matches the requested MongoDB schema:
 * id (ObjectId) -> string here for simulation
 * name (String)
 * icon (String)
 * quantity (Number)
 * parent_id (String, nullable)
 * updatedAt (Date)
 */
export interface Item {
  _id: string; // Simulating ObjectId
  name: string;
  icon: string; // Lucide icon name
  quantity: number;
  parent_id: string | null;
  updatedAt: string; // ISO Date string
  isContainer?: boolean; // Helper to distinguish folders from items in UI, optional in DB
}

export type CreateItemDTO = Omit<Item, '_id' | 'updatedAt'>;
