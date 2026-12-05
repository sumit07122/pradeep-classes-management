-- 0034: Stock & Operations Inventory + Accountant access to Admission Enquiries & Financial Leads

-- 1. Grant Finance Officer (accountant) read/insert/update access on admission_enquiries so Sales & Leads in Finance Desk works seamlessly
DROP POLICY IF EXISTS admission_enquiries_accountant_access ON public.admission_enquiries;
CREATE POLICY admission_enquiries_accountant_access
  ON public.admission_enquiries
  FOR SELECT
  TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'accountant'
  );

DROP POLICY IF EXISTS admission_enquiries_accountant_update ON public.admission_enquiries;
CREATE POLICY admission_enquiries_accountant_update
  ON public.admission_enquiries
  FOR UPDATE
  TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'accountant'
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'accountant'
  );

-- 2. Stock & Operations Inventory Table (Books, Study Modules, OMR Sheets, Stationery, Campus Assets)
CREATE TABLE IF NOT EXISTS public.institute_stock_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id uuid NOT NULL DEFAULT '11111111-2222-3333-4444-555555555555'::uuid,
  item_name text NOT NULL CHECK (char_length(trim(item_name)) BETWEEN 2 AND 140),
  sku_code text,
  category text NOT NULL CHECK (
    category IN ('study_material', 'test_stationery', 'classroom_asset', 'office_supplies', 'uniform_kit', 'other')
  ),
  unit_label text NOT NULL DEFAULT 'pcs',
  quantity_in_stock integer NOT NULL DEFAULT 0 CHECK (quantity_in_stock >= 0),
  min_stock_alert integer NOT NULL DEFAULT 5 CHECK (min_stock_alert >= 0),
  unit_cost numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  selling_price numeric(12,2) NOT NULL DEFAULT 0 CHECK (selling_price >= 0),
  location_room text,
  vendor_name text,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_items_inst_cat
  ON public.institute_stock_items (institute_id, category, is_active);

-- 3. Stock Movement Log (Restock, Issue to Batch/Teacher, Student Material Sale, Damaged/Write-off)
CREATE TABLE IF NOT EXISTS public.institute_stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id uuid NOT NULL DEFAULT '11111111-2222-3333-4444-555555555555'::uuid,
  stock_item_id uuid NOT NULL REFERENCES public.institute_stock_items(id) ON DELETE CASCADE,
  movement_type text NOT NULL CHECK (movement_type IN ('restock', 'issue_internal', 'student_sale', 'adjustment')),
  quantity_delta integer NOT NULL,
  unit_price numeric(12,2) NOT NULL DEFAULT 0,
  total_value numeric(12,2) NOT NULL DEFAULT 0,
  reference_note text,
  performed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  movement_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_item_date
  ON public.institute_stock_movements (stock_item_id, movement_date DESC);

-- RLS Policies for Stock & Operations (Owner, Admin, Super Admin, Accountant)
ALTER TABLE public.institute_stock_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_stock_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS stock_items_finance_admin_all ON public.institute_stock_items;
CREATE POLICY stock_items_finance_admin_all
  ON public.institute_stock_items
  FOR ALL
  TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND (
      public.is_current_user_admin()
      OR (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'accountant'
    )
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND (
      public.is_current_user_admin()
      OR (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'accountant'
    )
  );

DROP POLICY IF EXISTS stock_movements_finance_admin_all ON public.institute_stock_movements;
CREATE POLICY stock_movements_finance_admin_all
  ON public.institute_stock_movements
  FOR ALL
  TO authenticated
  USING (
    institute_id = public.current_user_institute_id()
    AND (
      public.is_current_user_admin()
      OR (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'accountant'
    )
  )
  WITH CHECK (
    institute_id = public.current_user_institute_id()
    AND (
      public.is_current_user_admin()
      OR (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'accountant'
    )
  );

-- Seed starter Pradeep Classes coaching stock catalog (only if empty)
INSERT INTO public.institute_stock_items (
  institute_id, item_name, sku_code, category, unit_label, quantity_in_stock, min_stock_alert, unit_cost, selling_price, location_room, vendor_name, notes
)
SELECT * FROM (
  VALUES
    ('11111111-2222-3333-4444-555555555555'::uuid, 'Navodaya & Sainik Entrance Practice Book Set', 'PC-MAT-NAV', 'study_material', 'sets', 25, 10, 180.00, 300.00, 'Office-IN Store', 'Mathura Print House', 'Printed practice booklets & previous year papers'),
    ('11111111-2222-3333-4444-555555555555'::uuid, 'Class 9th & 10th Board Science + Maths Module', 'PC-MAT-910', 'study_material', 'sets', 30, 10, 220.00, 350.00, 'Office-IN Store', 'Mathura Print House', 'Chapter-wise notes & formula bank'),
    ('11111111-2222-3333-4444-555555555555'::uuid, 'Weekly Test OMR & Answer Sheets (500 Pack)', 'PC-STA-OMR', 'test_stationery', 'packs', 8, 3, 240.00, 0.00, 'Exam Desk', 'Agra Paper Depot', 'Used in Sunday / weekly classroom tests'),
    ('11111111-2222-3333-4444-555555555555'::uuid, 'Whiteboard Marker & Duster Combo Box', 'PC-OFF-MRK', 'office_supplies', 'boxes', 12, 4, 150.00, 0.00, 'Reception Desk', 'Sonkh Road Stationers', 'Daily classroom teaching consumable'),
    ('11111111-2222-3333-4444-555555555555'::uuid, 'Pradeep Classes Printed Student ID Card & Lanyard', 'PC-KIT-IDC', 'uniform_kit', 'pcs', 40, 15, 35.00, 50.00, 'Reception Desk', 'City ID Printers', 'Issued upon new student admission'),
    ('11111111-2222-3333-4444-555555555555'::uuid, 'Classroom Dual-Desk Bench Set (2-Seater)', 'PC-AST-DSK', 'classroom_asset', 'units', 45, 5, 2800.00, 0.00, 'Senior & Junior Wings', 'Mathura Steel Furniture', 'Fixed classroom seating inventory')
) AS v(institute_id, item_name, sku_code, category, unit_label, quantity_in_stock, min_stock_alert, unit_cost, selling_price, location_room, vendor_name, notes)
WHERE NOT EXISTS (
  SELECT 1 FROM public.institute_stock_items WHERE institute_id = '11111111-2222-3333-4444-555555555555'::uuid
);
