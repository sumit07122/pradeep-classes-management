import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { createIncome, createExpense } from "./financeService";
import { invalidateFinanceCache } from "../utils/queryCache";
import { getLocalIsoDate } from "../utils/dateHelpers";
import { requireInstituteId } from "../utils/tenantContext";
import type {
  InstituteStockItem,
  InstituteStockMovement,
  PaymentMethod,
  StockCategory,
  StockMovementType,
} from "../types/finance";

let mockStockClient: any = null;
const inFlightMovements = new Set<string>();

export function setStockSupabaseClient(client: any) {
  mockStockClient = client;
}

function getClient(): any {
  if (mockStockClient) return mockStockClient;
  if (!isSupabaseConfigured || !supabase) return null;
  return supabase;
}

async function resolveStockInstituteId(
  client: any,
  explicitInstituteId?: string | null
): Promise<string> {
  return requireInstituteId(client, {
    explicitInstituteId,
    allowMockFallback: Boolean(mockStockClient || !isSupabaseConfigured),
  });
}

export const stockService = {
  async listStockItems(): Promise<{ data: InstituteStockItem[]; error?: string }> {
    const client = getClient();
    if (!client) return { data: [] };
    try {
      const instituteId = await resolveStockInstituteId(client);
      const { data, error } = await client
        .from("institute_stock_items")
        .select("*")
        .eq("institute_id", instituteId)
        .eq("is_active", true)
        .order("item_name", { ascending: true });

      if (error) throw error;
      return {
        data: (data || []).map((r: any) => ({
          ...r,
          unit_cost: Number(r.unit_cost) || 0,
          selling_price: Number(r.selling_price) || 0,
          quantity_in_stock: Number(r.quantity_in_stock) || 0,
          min_stock_alert: Number(r.min_stock_alert) || 0,
        })),
      };
    } catch (err: any) {
      return { data: [], error: err?.message || "Failed to load stock items." };
    }
  },

  async createStockItem(payload: {
    item_name: string;
    sku_code?: string;
    category: StockCategory;
    unit_label: string;
    quantity_in_stock: number;
    min_stock_alert: number;
    unit_cost: number;
    selling_price: number;
    location_room?: string;
    vendor_name?: string;
    notes?: string;
  }): Promise<{ data: InstituteStockItem | null; error?: string }> {
    const client = getClient();
    if (!client) {
      return { data: null, error: "Database unavailable." };
    }
    try {
      const cleanName = payload.item_name?.trim();
      if (!cleanName) {
        return { data: null, error: "Item name is required." };
      }
      const rawQty = Number(payload.quantity_in_stock);
      const rawMin = Number(payload.min_stock_alert);
      const rawCost = Number(payload.unit_cost);
      const rawPrice = Number(payload.selling_price);
      if (
        !Number.isFinite(rawQty) ||
        rawQty < 0 ||
        !Number.isFinite(rawMin) ||
        rawMin < 0 ||
        !Number.isFinite(rawCost) ||
        rawCost < 0 ||
        !Number.isFinite(rawPrice) ||
        rawPrice < 0
      ) {
        return { data: null, error: "Quantities and prices must be valid non-negative numbers." };
      }

      const instituteId = await resolveStockInstituteId(client);
      const { data: userRes } = await client.auth.getUser();
      const qty = Math.max(0, Math.round(rawQty));
      const { data, error } = await client
        .from("institute_stock_items")
        .insert({
          institute_id: instituteId,
          item_name: cleanName,
          sku_code: payload.sku_code?.trim() || null,
          category: payload.category,
          unit_label: payload.unit_label.trim() || "pcs",
          quantity_in_stock: qty,
          min_stock_alert: Math.max(0, Math.round(rawMin)),
          unit_cost: rawCost,
          selling_price: rawPrice,
          location_room: payload.location_room?.trim() || null,
          vendor_name: payload.vendor_name?.trim() || null,
          notes: payload.notes?.trim() || null,
          created_by: userRes?.user?.id || null,
        })
        .select()
        .single();

      if (error) throw error;

      if (qty > 0 && data) {
        const { error: movErr } = await client.from("institute_stock_movements").insert({
          institute_id: instituteId,
          stock_item_id: data.id,
          movement_type: "restock",
          quantity_delta: qty,
          unit_price: rawCost,
          total_value: qty * rawCost,
          reference_note: "Initial opening stock",
          performed_by: userRes?.user?.id || null,
          movement_date: getLocalIsoDate(),
        });
        if (movErr) {
          // Best-effort rollback of opening item if movement log failed
          await client.from("institute_stock_items").delete().eq("id", data.id);
          throw movErr;
        }
      }

      invalidateFinanceCache();
      return { data: data as InstituteStockItem };
    } catch (err: any) {
      return { data: null, error: err?.message || "Failed to add stock item." };
    }
  },

  async recordStockMovement(payload: {
    item: InstituteStockItem;
    movementType: StockMovementType;
    quantity: number;
    unitPrice: number;
    referenceNote?: string;
    paymentMethod?: PaymentMethod;
    alsoRecordFinanceLedger?: boolean;
  }): Promise<{ success: boolean; error?: string }> {
    const client = getClient();
    if (!client) {
      return { success: false, error: "Database unavailable." };
    }

    const rawQty = Number(payload.quantity);
    const rawUnitPrice = Number(payload.unitPrice);
    if (!Number.isFinite(rawQty) || Math.round(rawQty) <= 0) {
      return { success: false, error: "Quantity must be a positive whole number." };
    }
    if (!Number.isFinite(rawUnitPrice) || rawUnitPrice < 0) {
      return { success: false, error: "Unit price must be a valid non-negative number." };
    }

    const itemId = payload.item.id;
    if (inFlightMovements.has(itemId)) {
      return {
        success: false,
        error: "A stock update for this item is already in progress. Please wait.",
      };
    }

    inFlightMovements.add(itemId);
    try {
      const qty = Math.max(1, Math.round(rawQty));
      const isOutbound =
        payload.movementType === "issue_internal" || payload.movementType === "student_sale";
      const delta = isOutbound ? -qty : qty;

      const { data: freshItem, error: fetchErr } = await client
        .from("institute_stock_items")
        .select("quantity_in_stock")
        .eq("id", itemId)
        .maybeSingle();

      if (fetchErr) throw fetchErr;
      const currentStock = Number(freshItem?.quantity_in_stock ?? payload.item.quantity_in_stock) || 0;
      const newQty = currentStock + delta;

      if (newQty < 0) {
        return {
          success: false,
          error: `Only ${currentStock} ${payload.item.unit_label} available in stock.`,
        };
      }

      const { data: userRes } = await client.auth.getUser();
      const todayStr = getLocalIsoDate();
      const totalVal = Math.max(0, qty * rawUnitPrice);

      // Step 1: Optimistically update stock balance
      const { data: updatedRows, error: updErr } = await client
        .from("institute_stock_items")
        .update({
          quantity_in_stock: newQty,
          updated_at: new Date().toISOString(),
        })
        .eq("id", itemId)
        .eq("quantity_in_stock", currentStock)
        .select("id");

      if (updErr) throw updErr;
      if (updatedRows && updatedRows.length === 0) {
        return {
          success: false,
          error: "Stock quantity was modified concurrently. Please refresh and try again.",
        };
      }

      let insertedMovementId: string | null = null;
      let committed = false;

      try {
        const instituteId = await resolveStockInstituteId(client, payload.item.institute_id);
        // Step 2: Insert immutable stock movement log
        const { data: movRow, error: movErr } = await client
          .from("institute_stock_movements")
          .insert({
            institute_id: instituteId,
            stock_item_id: itemId,
            movement_type: payload.movementType,
            quantity_delta: delta,
            unit_price: Number(payload.unitPrice) || 0,
            total_value: totalVal,
            reference_note: payload.referenceNote?.trim() || null,
            performed_by: userRes?.user?.id || null,
            movement_date: todayStr,
          })
          .select("id")
          .single();

        if (movErr) throw movErr;
        insertedMovementId = movRow?.id || null;

        // Step 3: Sync with Finance Ledger when requested
        if (payload.alsoRecordFinanceLedger && totalVal > 0) {
          const payMethod: PaymentMethod = payload.paymentMethod || "cash";
          if (payload.movementType === "student_sale") {
            await createIncome({
              source_type: "study_material",
              amount: totalVal,
              income_date: todayStr,
              payment_method: payMethod,
              description: `Sold ${qty} ${payload.item.unit_label} of ${payload.item.item_name}${
                payload.referenceNote ? ` (${payload.referenceNote})` : ""
              }`,
            });
          } else if (payload.movementType === "restock") {
            await createExpense({
              category: "stationery_supplies",
              amount: totalVal,
              expense_date: todayStr,
              payment_method: payMethod,
              vendor_name: payload.item.vendor_name || undefined,
              description: `Restocked ${qty} ${payload.item.unit_label} of ${payload.item.item_name}`,
            });
          }
        }

        committed = true;
        invalidateFinanceCache();
        return { success: true };
      } finally {
        // Compensating rollback if Step 2 or Step 3 failed after Step 1 mutated stock
        if (!committed) {
          try {
            if (insertedMovementId) {
              await client
                .from("institute_stock_movements")
                .delete()
                .eq("id", insertedMovementId);
            }
          } catch (movRollbackErr) {
            console.error("Failed to roll back stock movement record:", movRollbackErr);
          }

          try {
            await client
              .from("institute_stock_items")
              .update({
                quantity_in_stock: currentStock,
                updated_at: new Date().toISOString(),
              })
              .eq("id", itemId)
              .eq("quantity_in_stock", newQty);
          } catch (stockRollbackErr) {
            console.error("Failed to roll back stock quantity:", stockRollbackErr);
          }
        }
      }
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to update stock movement." };
    } finally {
      inFlightMovements.delete(itemId);
    }
  },

  async listStockMovements(limit = 40): Promise<{ data: InstituteStockMovement[]; error?: string }> {
    const client = getClient();
    if (!client) return { data: [] };
    try {
      const instituteId = await resolveStockInstituteId(client);
      const { data, error } = await client
        .from("institute_stock_movements")
        .select("*, institute_stock_items(item_name, unit_label)")
        .eq("institute_id", instituteId)
        .order("movement_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) throw error;
      return {
        data: (data || []).map((m: any) => ({
          ...m,
          unit_price: Number(m.unit_price) || 0,
          total_value: Number(m.total_value) || 0,
          item_name: m.institute_stock_items?.item_name || "Stock Item",
          unit_label: m.institute_stock_items?.unit_label || "pcs",
        })),
      };
    } catch (err: any) {
      return { data: [], error: err?.message || "Failed to load stock movements." };
    }
  },
};

