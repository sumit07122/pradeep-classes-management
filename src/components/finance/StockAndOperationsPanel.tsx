import React, { useEffect, useMemo, useState } from "react";
import {
  Package,
  AlertTriangle,
  Plus,
  RefreshCw,
  ArrowUpCircle,
  ArrowDownCircle,
  Wrench,
  IndianRupee,
} from "lucide-react";
import { AlertNotice, Badge, Button, LoadingSpinner, Modal } from "../common";
import { stockService } from "../../services/stockService";
import type {
  InstituteExpense,
  InstituteStockItem,
  InstituteStockMovement,
  PaymentMethod,
  StockCategory,
  StockMovementType,
} from "../../types/finance";

interface StockAndOperationsPanelProps {
  expenses: InstituteExpense[];
  onDataMutated: () => void;
}

const CATEGORY_LABELS: Record<StockCategory, string> = {
  study_material: "Study Material / Books",
  test_stationery: "Test / OMR Stationery",
  uniform_kit: "ID Cards / Student Kits",
  office_supplies: "Teaching / Office Supplies",
  classroom_asset: "Classroom Furniture & Assets",
  other: "Other Operations",
};

export const StockAndOperationsPanel: React.FC<StockAndOperationsPanelProps> = ({
  expenses,
  onDataMutated,
}) => {
  const [items, setItems] = useState<InstituteStockItem[]>([]);
  const [movements, setMovements] = useState<InstituteStockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<"all" | StockCategory>("all");

  // Add Stock Item Modal
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSku, setNewSku] = useState("");
  const [newCategory, setNewCategory] = useState<StockCategory>("study_material");
  const [newUnit, setNewUnit] = useState("sets");
  const [newQty, setNewQty] = useState("10");
  const [newMinAlert, setNewMinAlert] = useState("5");
  const [newCost, setNewCost] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [newLocation, setNewLocation] = useState("Office-IN Store");
  const [newVendor, setNewVendor] = useState("");
  const [isSavingItem, setIsSavingItem] = useState(false);

  // Stock Movement Modal (Restock / Student Sale / Issue Internal)
  const [moveTarget, setMoveTarget] = useState<{
    item: InstituteStockItem;
    type: StockMovementType;
  } | null>(null);
  const [moveQty, setMoveQty] = useState("1");
  const [movePrice, setMovePrice] = useState("0");
  const [moveNote, setMoveNote] = useState("");
  const [movePaymentMethod, setMovePaymentMethod] = useState<PaymentMethod>("cash");
  const [syncFinanceLedger, setSyncFinanceLedger] = useState(true);
  const [isSavingMove, setIsSavingMove] = useState(false);

  const loadStock = async () => {
    setLoading(true);
    setError(null);
    try {
      const [itemsRes, movRes] = await Promise.all([
        stockService.listStockItems(),
        stockService.listStockMovements(30),
      ]);
      if (itemsRes.error) setError(itemsRes.error);
      setItems(itemsRes.data || []);
      setMovements(movRes.data || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load stock items.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStock();
  }, []);

  const stats = useMemo(() => {
    const lowStock = items.filter((i) => i.quantity_in_stock <= i.min_stock_alert);
    const totalValuation = items.reduce(
      (s, i) => s + i.quantity_in_stock * i.unit_cost,
      0
    );
    const nonPayrollOpsCost = expenses
      .filter((e) => e.status !== "reversed" && e.category !== "teacher_payroll")
      .reduce((s, e) => s + Number(e.amount || 0), 0);

    const opsByCat: Record<string, number> = {};
    expenses
      .filter((e) => e.status !== "reversed" && e.category !== "teacher_payroll")
      .forEach((e) => {
        opsByCat[e.category] = (opsByCat[e.category] || 0) + Number(e.amount || 0);
      });

    return {
      totalSkus: items.length,
      lowStockCount: lowStock.length,
      totalValuation,
      nonPayrollOpsCost,
      opsRows: Object.entries(opsByCat).sort(([, a], [, b]) => b - a),
    };
  }, [items, expenses]);

  const filteredItems = useMemo(
    () => (categoryFilter === "all" ? items : items.filter((i) => i.category === categoryFilter)),
    [items, categoryFilter]
  );

  const handleAddStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setIsSavingItem(true);
    setError(null);
    try {
      const res = await stockService.createStockItem({
        item_name: newName,
        sku_code: newSku,
        category: newCategory,
        unit_label: newUnit,
        quantity_in_stock: Number(newQty) || 0,
        min_stock_alert: Number(newMinAlert) || 5,
        unit_cost: Number(newCost) || 0,
        selling_price: Number(newPrice) || 0,
        location_room: newLocation,
        vendor_name: newVendor,
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      setNotice(`Added "${newName}" to Pradeep Classes inventory.`);
      setNewName("");
      setNewSku("");
      setNewCost("");
      setNewPrice("");
      setNewVendor("");
      setIsAddOpen(false);
      await loadStock();
    } catch (err: any) {
      setError(err?.message || "Failed to add stock item.");
    } finally {
      setIsSavingItem(false);
    }
  };

  const openMovement = (item: InstituteStockItem, type: StockMovementType) => {
    setMoveTarget({ item, type });
    setMoveQty("1");
    setMovePrice(
      type === "student_sale"
        ? String(item.selling_price || item.unit_cost || 0)
        : String(item.unit_cost || 0)
    );
    setMoveNote("");
    setMovePaymentMethod("cash");
    setSyncFinanceLedger(type === "student_sale" || type === "restock");
  };

  const handleRecordMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTarget) return;
    setIsSavingMove(true);
    setError(null);
    try {
      const res = await stockService.recordStockMovement({
        item: moveTarget.item,
        movementType: moveTarget.type,
        quantity: Number(moveQty) || 1,
        unitPrice: Number(movePrice) || 0,
        referenceNote: moveNote,
        paymentMethod: movePaymentMethod,
        alsoRecordFinanceLedger: syncFinanceLedger,
      });
      if (!res.success) {
        setError(res.error || "Failed to update stock.");
        return;
      }

      setNotice(`Updated stock for "${moveTarget.item.item_name}".`);
      setMoveTarget(null);
      await loadStock();
      onDataMutated();
    } catch (err: any) {
      setError(err?.message || "Failed to update stock.");
    } finally {
      setIsSavingMove(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-[#102f50] font-['Manrope'] flex items-center gap-2">
            <Package size={18} className="text-amber-600" />
            Pradeep Classes — Stock, Study Material &amp; Campus Operations
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage printed modules, OMR test sheets, classroom furniture, vendor restocks, and campus running costs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadStock} icon={<RefreshCw size={14} />}>
            Refresh Stock
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsAddOpen(true)}
            icon={<Plus size={14} />}
          >
            Add Item / Asset
          </Button>
        </div>
      </div>

      {error && <AlertNotice type="error" message={error} onDismiss={() => setError(null)} />}
      {notice && <AlertNotice type="success" message={notice} onDismiss={() => setNotice(null)} />}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Tracked Stock &amp; Assets
            </span>
            <Package size={18} className="text-[#16466f]" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{stats.totalSkus}</div>
          <div className="text-[11px] text-slate-500 mt-1">Active books, consumables &amp; benches</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Low-Stock Alerts
            </span>
            <AlertTriangle
              size={18}
              className={stats.lowStockCount > 0 ? "text-rose-600" : "text-emerald-600"}
            />
          </div>
          <div
            className={`text-2xl font-extrabold tabular-nums ${
              stats.lowStockCount > 0 ? "text-rose-600" : "text-emerald-700"
            }`}
          >
            {stats.lowStockCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Items at or below reorder threshold</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Inventory &amp; Asset Value
            </span>
            <IndianRupee size={18} className="text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
            ₹{stats.totalValuation.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">At purchase unit cost valuation</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Campus Operations Cost
            </span>
            <Wrench size={18} className="text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-rose-600 tabular-nums">
            ₹{stats.nonPayrollOpsCost.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Rent, utilities, printing &amp; maintenance</div>
        </div>
      </div>

      {/* Category Filter */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`px-3 py-1.5 rounded-lg cursor-pointer ${
              categoryFilter === "all"
                ? "bg-[#102f50] text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            All Categories ({items.length})
          </button>
          {(Object.keys(CATEGORY_LABELS) as StockCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                categoryFilter === cat
                  ? "bg-[#102f50] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-12">
            <LoadingSpinner label="Loading stock & campus operations..." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Item &amp; Location</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-center">In Stock</th>
                  <th className="py-3 px-4 text-right">Cost / Sell Price</th>
                  <th className="py-3 px-4 text-right">Stock Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => {
                  const isLow = item.quantity_in_stock <= item.min_stock_alert;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{item.item_name}</div>
                        <div className="text-[11px] text-slate-400">
                          {item.sku_code ? `${item.sku_code} · ` : ""}
                          {item.location_room || "Main Store"}
                          {item.vendor_name ? ` · ${item.vendor_name}` : ""}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant="neutral" size="sm">
                          {CATEGORY_LABELS[item.category]}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <Badge variant={isLow ? "danger" : "success"} size="sm">
                          {item.quantity_in_stock} {item.unit_label}
                        </Badge>
                        {isLow && (
                          <div className="text-[10px] font-bold text-rose-600 mt-0.5">
                            Low (Min {item.min_stock_alert})
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <div className="font-semibold text-slate-700">
                          Cost: ₹{item.unit_cost.toLocaleString("en-IN")}
                        </div>
                        {item.selling_price > 0 && (
                          <div className="text-[11px] font-bold text-emerald-700">
                            Sell: ₹{item.selling_price.toLocaleString("en-IN")}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openMovement(item, "restock")}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-[11px] font-bold cursor-pointer"
                          >
                            <ArrowUpCircle size={12} />
                            Restock
                          </button>
                          {item.selling_price > 0 ? (
                            <button
                              type="button"
                              onClick={() => openMovement(item, "student_sale")}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 text-[11px] font-bold cursor-pointer"
                            >
                              <ArrowDownCircle size={12} />
                              Sell
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openMovement(item, "issue_internal")}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 text-[11px] font-bold cursor-pointer"
                            >
                              <ArrowDownCircle size={12} />
                              Issue
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bottom Split: Operational Expenses Breakdown + Stock Movement Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <h3 className="text-sm font-extrabold text-slate-900 font-['Manrope'] mb-3">
            Campus Operational Expense Breakdown
          </h3>
          {stats.opsRows.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              No operational expenses recorded in this period yet.
            </p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {stats.opsRows.map(([cat, amt]) => (
                <div
                  key={cat}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100"
                >
                  <span className="font-semibold text-slate-700 capitalize">
                    {cat.replace(/_/g, " ")}
                  </span>
                  <span className="font-extrabold text-rose-600 tabular-nums">
                    ₹{amt.toLocaleString("en-IN")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <h3 className="text-sm font-extrabold text-slate-900 font-['Manrope'] mb-3">
            Recent Stock &amp; Material Movements
          </h3>
          {movements.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              Stock restocks, student book sales, and classroom issues will appear here.
            </p>
          ) : (
            <div className="space-y-2 text-xs max-h-64 overflow-y-auto pr-1">
              {movements.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100 gap-3"
                >
                  <div>
                    <div className="font-bold text-slate-800">{m.item_name}</div>
                    <div className="text-[11px] text-slate-400">
                      {m.movement_date} · {m.movement_type.replace("_", " ")}
                      {m.reference_note ? ` — ${m.reference_note}` : ""}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`font-extrabold tabular-nums ${
                        m.quantity_delta >= 0 ? "text-emerald-700" : "text-amber-700"
                      }`}
                    >
                      {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}{" "}
                      {m.unit_label}
                    </span>
                    {m.total_value > 0 && (
                      <div className="text-[10px] text-slate-500 tabular-nums">
                        ₹{m.total_value.toLocaleString("en-IN")}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal 1: Add Stock Item / Asset */}
      <Modal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        title="Add Stock Item / Coaching Asset"
      >
        <form onSubmit={handleAddStock} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Item Name *</label>
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Class 10th Maths Practice Set"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as StockCategory)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
              >
                {(Object.keys(CATEGORY_LABELS) as StockCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">SKU / Code</label>
              <input
                value={newSku}
                onChange={(e) => setNewSku(e.target.value)}
                placeholder="e.g. PC-MAT-01"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Opening Quantity</label>
              <input
                type="number"
                min="0"
                value={newQty}
                onChange={(e) => setNewQty(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Unit (pcs / sets / boxes)</label>
              <input
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Unit Purchase Cost (₹)</label>
              <input
                type="number"
                min="0"
                value={newCost}
                onChange={(e) => setNewCost(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Student Selling Price (₹)</label>
              <input
                type="number"
                min="0"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                placeholder="0 if internal use"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Low Stock Alert At</label>
              <input
                type="number"
                min="0"
                value={newMinAlert}
                onChange={(e) => setNewMinAlert(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Storage Room / Wing</label>
              <input
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Supplier / Printer Name</label>
              <input
                value={newVendor}
                onChange={(e) => setNewVendor(e.target.value)}
                placeholder="e.g. Mathura Print House"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSavingItem}>
              Save Stock Item
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal 2: Record Movement (Restock / Sale / Issue) */}
      <Modal
        isOpen={Boolean(moveTarget)}
        onClose={() => setMoveTarget(null)}
        title={
          moveTarget?.type === "restock"
            ? "Restock Inventory (+ In)"
            : moveTarget?.type === "student_sale"
            ? "Sell Study Material / Kit (- Out)"
            : "Issue Stock for Classroom Use (- Out)"
        }
      >
        {moveTarget && (
          <form onSubmit={handleRecordMovement} className="space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="font-bold text-slate-900">{moveTarget.item.item_name}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Current Available: <b>{moveTarget.item.quantity_in_stock} {moveTarget.item.unit_label}</b>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Quantity *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={moveQty}
                  onChange={(e) => setMoveQty(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Unit Price (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={movePrice}
                  onChange={(e) => setMovePrice(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Reference / Student / Batch Note</label>
              <input
                value={moveNote}
                onChange={(e) => setMoveNote(e.target.value)}
                placeholder="e.g. Issued to Batch 9th or Sold to Aarav"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>

            {(moveTarget.type === "student_sale" || moveTarget.type === "restock") && (
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-emerald-950">
                  <input
                    type="checkbox"
                    checked={syncFinanceLedger}
                    onChange={(e) => setSyncFinanceLedger(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>
                    {moveTarget.type === "student_sale"
                      ? "Automatically record Study Material Income in Finance Ledger"
                      : "Automatically record Stationery/Supplies Expense in Finance Ledger"}
                  </span>
                </label>

                {syncFinanceLedger && (
                  <select
                    value={movePaymentMethod}
                    onChange={(e) => setMovePaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-lg border border-emerald-200 bg-white px-3 py-2"
                  >
                    <option value="cash">Cash Counter</option>
                    <option value="upi">UPI / QR Code</option>
                    <option value="bank_transfer">Bank / IMPS</option>
                  </select>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setMoveTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSavingMove}>
                Confirm Stock Update
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
