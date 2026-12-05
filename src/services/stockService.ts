import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { createIncome, createExpense } from "./financeService";
import type {
  InstituteStockItem,
  InstituteStockMovement,
  PaymentMethod,
  StockCategory,
  StockMovementType,
} from "../types/finance";

const INSTITUTE_ID = "11111111-2222-3333-4444-555555555555";

export const stockService = {
  async listStockItems(): Promise<{ data: InstituteStockItem[]; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { data: [] };
    try {
      const { data, error } = await supabase
        .from("institute_stock_items")
        .select("*")
        .eq("institute_id", INSTITUTE_ID)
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
    if (!isSupabaseConfigured || !supabase) {
      return { data: null, error: "Database unavailable." };
    }
    try {
      const { data: userRes } = await supabase.auth.getUser();
      const qty = Math.max(0, Math.round(payload.quantity_in_stock));
      const { data, error } = await supabase
        .from("institute_stock_items")
        .insert({
          institute_id: INSTITUTE_ID,
          item_name: payload.item_name.trim(),
          sku_code: payload.sku_code?.trim() || null,
          category: payload.category,
          unit_label: payload.unit_label.trim() || "pcs",
          quantity_in_stock: qty,
          min_stock_alert: Math.max(0, Math.round(payload.min_stock_alert)),
          unit_cost: Math.max(0, Number(payload.unit_cost) || 0),
          selling_price: Math.max(0, Number(payload.selling_price) || 0),
          location_room: payload.location_room?.trim() || null,
          vendor_name: payload.vendor_name?.trim() || null,
          notes: payload.notes?.trim() || null,
          created_by: userRes?.user?.id || null,
        })
        .select()
        .single();

      if (error) throw error;

      if (qty > 0 && data) {
        await supabase.from("institute_stock_movements").insert({
          institute_id: INSTITUTE_ID,
          stock_item_id: data.id,
          movement_type: "restock",
          quantity_delta: qty,
          unit_price: Number(payload.unit_cost) || 0,
          total_value: qty * (Number(payload.unit_cost) || 0),
          reference_note: "Initial opening stock",
          performed_by: userRes?.user?.id || null,
          movement_date: new Date().toLocaleDateString("en-CA"),
        });
      }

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
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, error: "Database unavailable." };
    }
    try {
      const qty = Math.max(1, Math.round(payload.quantity));
      const isOutbound =
        payload.movementType === "issue_internal" || payload.movementType === "student_sale";
      const delta = isOutbound ? -qty : qty;
      const newQty = payload.item.quantity_in_stock + delta;

      if (newQty < 0) {
        return {
          success: false,
          error: `Only ${payload.item.quantity_in_stock} ${payload.item.unit_label} available in stock.`,
        };
      }

      const { data: userRes } = await supabase.auth.getUser();
      const todayStr = new Date().toLocaleDateString("en-CA");
      const totalVal = Math.max(0, qty * (Number(payload.unitPrice) || 0));

      const { error: updErr } = await supabase
        .from("institute_stock_items")
        .update({
          quantity_in_stock: newQty,
          updated_at: new Date().toISOString(),
        })
        .eq("id", payload.item.id);
      if (updErr) throw updErr;

      const { error: movErr } = await supabase.from("institute_stock_movements").insert({
        institute_id: INSTITUTE_ID,
        stock_item_id: payload.item.id,
        movement_type: payload.movementType,
        quantity_delta: delta,
        unit_price: Number(payload.unitPrice) || 0,
        total_value: totalVal,
        reference_note: payload.referenceNote?.trim() || null,
        performed_by: userRes?.user?.id || null,
        movement_date: todayStr,
      });
      if (movErr) throw movErr;

      // Sync with Finance Ledger when requested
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

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to update stock movement." };
    }
  },

  async listStockMovements(limit = 40): Promise<{ data: InstituteStockMovement[]; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { data: [] };
    try {
      const { data, error } = await supabase
        .from("institute_stock_movements")
        .select("*, institute_stock_items(item_name, unit_label)")
        .eq("institute_id", INSTITUTE_ID)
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
