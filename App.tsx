import React, { useState } from 'react';
import { 
  QueryClient, 
  QueryClientProvider, 
  useQuery, 
  useMutation, 
  useQueryClient 
} from '@tanstack/react-query';
import { Item, CreateItemDTO } from './types';
import { itemService } from './services/itemService';
import { IconRenderer } from './components/IconRenderer';
import { AddItemModal } from './components/AddItemModal';
import { MoveItemModal } from './components/MoveItemModal';
import { SearchModal } from './components/SearchModal';
import { MoreHorizontal, Plus, Search, Trash2, Edit2, FolderInput, Hash, Loader2, FileDown } from 'lucide-react';

// 1. Configure QueryClient with Synchronization Settings
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, 
      gcTime: 1000 * 60 * 10,
      retry: 1,
      // Enable refetch on window focus to ensure data freshness when switching tabs/apps
      refetchOnWindowFocus: true, 
      // Auto-poll every 30 seconds to sync multi-device state
      refetchInterval: 30000, 
    },
  },
});

const InventoryApp: React.FC = () => {
  const [currentParentId, setCurrentParentId] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  
  const [editingItem, setEditingItem] = useState<Item | undefined>(undefined);
  const [movingItem, setMovingItem] = useState<Item | null>(null);
  
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  // Statistics & Export State
  const [toast, setToast] = useState<{message: string, visible: boolean}>({ message: '', visible: false });
  const [calculatingStats, setCalculatingStats] = useState(false);

  const qc = useQueryClient();

  // Queries
  const { data: items = [] } = useQuery({
    queryKey: ['items', currentParentId],
    queryFn: () => itemService.getItemsByParent(currentParentId),
  });

  const { data: breadcrumbs = [] } = useQuery({
    queryKey: ['breadcrumbs', currentParentId],
    queryFn: () => itemService.getPath(currentParentId),
  });

  // --- Mutations ---

  const createItemMutation = useMutation({
    mutationFn: (data: CreateItemDTO) => itemService.createItem(data),
    onMutate: async (newItemDTO) => {
      await qc.cancelQueries({ queryKey: ['items', newItemDTO.parent_id] });
      const previousItems = qc.getQueryData<Item[]>(['items', newItemDTO.parent_id]);
      
      const optimisticItem: Item = {
        _id: `temp-${Date.now()}`,
        ...newItemDTO,
        updatedAt: new Date().toISOString(),
      };

      qc.setQueryData<Item[]>(['items', newItemDTO.parent_id], (old = []) => [...old, optimisticItem]);
      return { previousItems };
    },
    onError: (err, newItem, context) => {
      if (context?.previousItems) qc.setQueryData(['items', newItem.parent_id], context.previousItems);
      alert("Failed to create item.");
    },
    onSettled: (data, error, vars) => {
      qc.invalidateQueries({ queryKey: ['items', vars.parent_id] });
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: (id: string) => itemService.deleteItem(id),
    onMutate: async (idToDelete) => {
      await qc.cancelQueries({ queryKey: ['items', currentParentId] });
      const previousItems = qc.getQueryData<Item[]>(['items', currentParentId]);
      qc.setQueryData<Item[]>(['items', currentParentId], (old = []) => old.filter(item => item._id !== idToDelete));
      return { previousItems };
    },
    onError: (err, id, context) => {
      if (context?.previousItems) qc.setQueryData(['items', currentParentId], context.previousItems);
      alert("Failed to delete item.");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['items', currentParentId] });
    },
  });

  const updateItemMutation = useMutation({
    mutationFn: (vars: { id: string; data: Partial<Item> }) => itemService.updateItem(vars.id, vars.data),
    onMutate: async ({ id, data }) => {
      await qc.cancelQueries({ queryKey: ['items', currentParentId] });
      const previousItems = qc.getQueryData<Item[]>(['items', currentParentId]);
      qc.setQueryData<Item[]>(['items', currentParentId], (old = []) => 
        old.map(item => item._id === id ? { ...item, ...data, updatedAt: new Date().toISOString() } : item)
      );
      return { previousItems };
    },
    onError: (err, vars, context) => {
      if (context?.previousItems) qc.setQueryData(['items', currentParentId], context.previousItems);
      alert("Failed to update item.");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['items', currentParentId] });
    },
  });

  const moveItemMutation = useMutation({
    mutationFn: (vars: { id: string; newParentId: string | null }) => itemService.moveItem(vars.id, vars.newParentId),
    onMutate: async ({ id }) => {
      await qc.cancelQueries({ queryKey: ['items', currentParentId] });
      const previousItems = qc.getQueryData<Item[]>(['items', currentParentId]);
      
      qc.setQueryData<Item[]>(['items', currentParentId], (old = []) => 
        old.filter(item => item._id !== id)
      );
      return { previousItems };
    },
    onError: (err, vars, context) => {
      if (context?.previousItems) qc.setQueryData(['items', currentParentId], context.previousItems);
      alert("Failed to move item.");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['items', currentParentId] });
      qc.invalidateQueries({ queryKey: ['containers'] });
    }
  });

  // --- Handlers ---

  const handleNavigate = (id: string | null) => {
    setCurrentParentId(id);
    setActiveMenuId(null);
  };

  const handleCreateOrUpdate = async (data: CreateItemDTO) => {
    if (editingItem) {
      await updateItemMutation.mutateAsync({ id: editingItem._id, data });
    } else {
      await createItemMutation.mutateAsync(data);
    }
  };

  const handleMove = async (itemId: string, newParentId: string | null) => {
    await moveItemMutation.mutateAsync({ id: itemId, newParentId });
  };

  const openAddModal = () => {
    setEditingItem(undefined);
    setIsAddModalOpen(true);
    setActiveMenuId(null);
  };

  const openEditModal = (item: Item) => {
    setEditingItem(item);
    setIsAddModalOpen(true);
    setActiveMenuId(null);
  };

  const openMoveModal = (item: Item) => {
    setMovingItem(item);
    setIsMoveModalOpen(true);
    setActiveMenuId(null);
  };

  const handleDelete = async (id: string) => {
    if (confirm("Are you sure? This will delete this item and all its contents.")) {
      await deleteItemMutation.mutateAsync(id);
      setActiveMenuId(null);
    }
  };

  const handleCalculateStats = async () => {
    setCalculatingStats(true);
    try {
      const total = await itemService.calculateTotalQuantity(currentParentId);
      setToast({ message: `Total items: ${total}`, visible: true });
      // Extended duration to 6 seconds for better readability
      setTimeout(() => setToast(prev => ({ ...prev, visible: false })), 6000);
    } catch (e) {
      console.error(e);
      alert("Failed to calculate stats");
    } finally {
      setCalculatingStats(false);
    }
  };

  const handleExport = async () => {
    if (!confirm("Download inventory as Markdown?")) return;
    
    try {
      setToast({ message: "Generating export...", visible: true });
      const markdown = await itemService.exportAsMarkdown();
      
      const blob = new Blob([markdown], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `inventory-${new Date().toISOString().split('T')[0]}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      setToast({ message: "Export downloaded!", visible: true });
      setTimeout(() => setToast(prev => ({ ...prev, visible: false })), 3000);
    } catch (e) {
      console.error(e);
      alert("Failed to export data");
    }
  };

  return (
    <div className="min-h-screen flex flex-col max-w-md mx-auto bg-white text-[#37352f]" onClick={() => setActiveMenuId(null)}>
      
      {/* Toast Notification - Moved to Bottom Center */}
      <div 
        className={`
          fixed bottom-24 left-1/2 -translate-x-1/2 z-[60] 
          bg-gray-800/90 backdrop-blur-md text-white 
          px-6 py-3 rounded-2xl shadow-xl 
          text-base font-medium tracking-wide
          transition-all duration-300 ease-out border border-white/10
          ${toast.visible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-4 scale-95 pointer-events-none'}
        `}
      >
        {toast.message}
      </div>

      {/* Notion-style Header with Breadcrumbs */}
      <header className="sticky top-0 z-10 bg-white/90 backdrop-blur-sm border-b border-gray-100">
        <div className="flex items-center justify-between px-4 py-3">
          {/* Breadcrumbs Navigation */}
          <nav className="flex items-center text-sm text-gray-500 overflow-x-auto scrollbar-hide flex-1 mr-2">
            <button 
              onClick={() => handleNavigate(null)}
              className={`flex items-center hover:bg-gray-100 px-2 py-1 rounded-md transition-colors whitespace-nowrap ${currentParentId === null ? 'text-black font-semibold bg-gray-50' : ''}`}
            >
              {currentParentId === null && <span className="mr-1">🏠</span>}
              <span>Home</span>
            </button>
            
            {breadcrumbs.map((crumb) => (
              <React.Fragment key={crumb._id}>
                <span className="mx-1 text-gray-300">/</span>
                <button 
                  onClick={() => handleNavigate(crumb._id)}
                  className={`hover:bg-gray-100 px-2 py-1 rounded-md transition-colors whitespace-nowrap flex items-center gap-1.5 ${crumb._id === currentParentId ? 'text-black font-semibold bg-gray-50' : ''}`}
                >
                   <span className="text-base leading-none">{crumb.icon}</span>
                   <span>{crumb.name}</span>
                </button>
              </React.Fragment>
            ))}
          </nav>
          
          <div className="flex items-center gap-1">
            {/* Export Icon */}
            <button
              onClick={handleExport}
              className="p-2 text-gray-400 hover:text-black hover:bg-gray-100 rounded-full transition-colors flex-shrink-0"
              title="Export to Markdown"
            >
              <FileDown size={20} />
            </button>
            
            {/* Search Icon */}
            <button 
              onClick={() => setIsSearchOpen(true)}
              className="p-2 text-gray-400 hover:text-black hover:bg-gray-100 rounded-full transition-colors flex-shrink-0"
            >
              <Search size={20} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content List */}
      <main className="flex-1 px-3 py-2 pb-24">
        <div className="flex flex-col gap-1 pb-20">
          {items.map((item) => (
            <div 
              key={item._id}
              onClick={() => item.isContainer ? handleNavigate(item._id) : null}
              className={`
                group flex items-center justify-between p-3 rounded-xl hover:bg-gray-50 transition-all duration-200 relative border border-transparent hover:border-gray-100
                ${item.isContainer ? 'cursor-pointer active:scale-[0.99]' : 'cursor-default'}
                ${item._id.startsWith('temp') ? 'opacity-70' : 'opacity-100'} 
              `}
            >
              <div className="flex items-center gap-4 flex-1 overflow-hidden">
                {/* Visual Point: Larger, centered Emoji */}
                <div className="flex-shrink-0 flex items-center justify-center w-11 h-11 bg-white border border-gray-100 shadow-sm rounded-lg text-2xl group-hover:shadow-md transition-shadow">
                  <IconRenderer iconName={item.icon} size={30} />
                </div>
                
                <div className="flex flex-col overflow-hidden">
                  <span className="truncate text-[16px] font-medium text-[#37352f] leading-tight mb-0.5">
                    {item.name}
                  </span>
                  
                  {item.quantity > 1 && (
                    <span className="inline-flex items-center w-fit px-1.5 py-0.5 bg-gray-100 text-gray-500 text-[11px] font-medium rounded-full">
                      Quantity: {item.quantity}
                    </span>
                  )}
                </div>
              </div>

              {/* Menu Button */}
              <button 
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveMenuId(activeMenuId === item._id ? null : item._id);
                }}
                className={`
                  p-2 rounded-full text-gray-300 hover:text-gray-600 transition-all
                  ${activeMenuId === item._id ? 'opacity-100 bg-gray-200 text-gray-800' : 'opacity-0 group-hover:opacity-100 hover:bg-gray-100'}
                `}
              >
                <MoreHorizontal size={20} />
              </button>

              {/* Popup Menu */}
              {activeMenuId === item._id && (
                <div className="absolute right-10 top-8 z-20 w-40 bg-white rounded-xl shadow-2xl border border-gray-100 py-1.5 overflow-hidden animate-in fade-in zoom-in-95 duration-150 origin-top-right">
                  <button 
                    onClick={(e) => { e.stopPropagation(); openEditModal(item); }}
                    className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-3 transition-colors"
                  >
                    <Edit2 size={15} /> Rename
                  </button>
                  <button 
                    onClick={(e) => { e.stopPropagation(); openMoveModal(item); }}
                    className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-3 transition-colors"
                  >
                    <FolderInput size={15} /> Move to
                  </button>
                  <div className="h-px bg-gray-100 my-1 mx-2"></div>
                  <button 
                    onClick={(e) => { e.stopPropagation(); handleDelete(item._id); }}
                    className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 flex items-center gap-3 transition-colors"
                  >
                    <Trash2 size={15} /> Delete
                  </button>
                </div>
              )}
            </div>
          ))}

          {items.length === 0 && (
             <div 
               onClick={openAddModal}
               className="group flex flex-col items-center justify-center py-12 text-gray-300 hover:text-gray-400 cursor-pointer transition-colors border-2 border-dashed border-gray-100 rounded-xl hover:border-gray-200 mt-4"
             >
                <Plus size={32} className="mb-2 opacity-50" />
                <span className="text-sm font-medium">Tap to add your first item</span>
             </div>
          )}
        </div>
      </main>

      {/* Statistics Button (Bottom Left) */}
      <div className="fixed bottom-8 left-6">
        <button
          onClick={handleCalculateStats}
          disabled={calculatingStats}
          className="bg-white hover:bg-gray-50 text-gray-600 border border-gray-200 rounded-full w-12 h-12 flex items-center justify-center shadow-lg active:scale-95 transition-all z-30"
          title="Calculate Total Quantity"
        >
          {calculatingStats ? <Loader2 size={20} className="animate-spin text-blue-500" /> : <Hash size={20} />}
        </button>
      </div>

      {/* Add Button (Bottom Right) */}
      <div className="fixed bottom-8 right-6">
        <button
          onClick={(e) => { e.stopPropagation(); openAddModal(); }}
          className="bg-[#2eaadc] hover:bg-[#2096c4] text-white rounded-full w-14 h-14 flex items-center justify-center shadow-xl shadow-blue-500/30 active:scale-90 transition-all z-30"
        >
          <Plus size={28} />
        </button>
      </div>

      <AddItemModal 
        isOpen={isAddModalOpen} 
        onClose={() => setIsAddModalOpen(false)} 
        onSubmit={handleCreateOrUpdate}
        parentId={currentParentId}
        initialData={editingItem}
      />
      
      <MoveItemModal
        isOpen={isMoveModalOpen}
        onClose={() => setIsMoveModalOpen(false)}
        itemToMove={movingItem}
        onMove={handleMove}
      />

      <SearchModal 
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onNavigate={handleNavigate}
      />
    </div>
  );
};

// Root Component
const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <InventoryApp />
    </QueryClientProvider>
  );
};

export default App;