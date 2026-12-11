/**
 * enrollRegisterRoster.ts
 * Transcribes the 112 students across 3 physical attendance registers (UKG to 11th class),
 * assigns each student strictly to their correct coaching batch, and provisions
 * new admission records for students not yet in the system.
 */
import { supabase } from "../src/lib/supabase";

const INSTITUTE_ID = (process.env.INSTITUTE_ID || "").trim();

export interface RegisterStudent {
  name: string;
  className: string;
  admissionDate?: string;
  batchTarget: string;
}

export const REGISTER_ROSTER: RegisterStudent[] = [
  // --- SHEET 1: Class 8th, 9th, 10th, 11th ---
  // Class VIII -> Entrance Batch 7th-8th Class
  { name: "Arav", className: "8th", admissionDate: "2026-07-08", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Aditya", className: "8th", admissionDate: "2026-07-04", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Atul", className: "8th", admissionDate: "2026-04-21", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Harish", className: "8th", admissionDate: "2026-04-16", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Khushi", className: "8th", admissionDate: "2026-07-01", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Manish", className: "8th", admissionDate: "2026-02-18", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Siddharth", className: "8th", admissionDate: "2026-07-10", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Advin", className: "8th", admissionDate: "2026-04-26", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Nitin", className: "8th", admissionDate: "2026-08-03", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Inderjeet", className: "8th", admissionDate: "2026-09-24", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Kanha", className: "8th", admissionDate: "2026-09-30", batchTarget: "Entrance Batch 7th-8th Class" },

  // Class IX -> Batch 9th
  { name: "Ankush", className: "9th", admissionDate: "2026-07-01", batchTarget: "Batch 9th" },
  { name: "Atharv", className: "9th", admissionDate: "2026-04-13", batchTarget: "Batch 9th" },
  { name: "Jay", className: "9th", admissionDate: "2026-07-01", batchTarget: "Batch 9th" },
  { name: "Krishna", className: "9th", admissionDate: "2026-07-01", batchTarget: "Batch 9th" },
  { name: "Mohit", className: "9th", admissionDate: "2026-07-01", batchTarget: "Batch 9th" },
  { name: "Pratik", className: "9th", admissionDate: "2026-07-01", batchTarget: "Batch 9th" },
  { name: "Raghav", className: "9th", admissionDate: "2026-07-06", batchTarget: "Batch 9th" },
  { name: "Sandhya", className: "9th", admissionDate: "2026-07-01", batchTarget: "Batch 9th" },
  { name: "Ujjawal", className: "9th", admissionDate: "2026-04-27", batchTarget: "Batch 9th" },
  { name: "Vaishnavi", className: "9th", admissionDate: "2026-04-01", batchTarget: "Batch 9th" },
  { name: "Gauri", className: "9th", admissionDate: "2026-07-23", batchTarget: "Batch 9th" },
  { name: "Harsh", className: "9th", admissionDate: "2026-07-25", batchTarget: "Batch 9th" },
  { name: "Tejash", className: "9th", admissionDate: "2026-07-27", batchTarget: "Batch 9th" },
  { name: "Navya", className: "9th", admissionDate: "2026-08-03", batchTarget: "Batch 9th" },
  { name: "Tarun Agr", className: "9th", admissionDate: "2026-10-07", batchTarget: "Batch 9th" },
  { name: "Renu", className: "9th", admissionDate: "2026-10-10", batchTarget: "Batch 9th" },
  { name: "Kunal", className: "9th", admissionDate: "2026-07-07", batchTarget: "Batch 9th" },
  { name: "Sumit", className: "9th", admissionDate: "2026-07-01", batchTarget: "Batch 9th" },
  { name: "Raja Singh", className: "9th", admissionDate: "2026-11-16", batchTarget: "Batch 9th" },
  { name: "Bhupendra Singh", className: "9th", admissionDate: "2026-10-24", batchTarget: "Batch 9th" },

  // Class X -> Batch 10th
  { name: "Vaibhav", className: "10th", admissionDate: "2026-05-20", batchTarget: "Batch 10th" },
  { name: "Krishangi", className: "10th", admissionDate: "2026-06-21", batchTarget: "Batch 10th" },
  { name: "Ankit", className: "10th", admissionDate: "2026-07-01", batchTarget: "Batch 10th" },
  { name: "Ananya", className: "10th", admissionDate: "2026-08-03", batchTarget: "Batch 10th" },
  { name: "Lucky", className: "10th", admissionDate: "2026-08-01", batchTarget: "Batch 10th" },
  { name: "Cheshta", className: "10th", admissionDate: "2026-08-07", batchTarget: "Batch 10th" },

  // Class XI -> Special Target Batch
  { name: "Jaya", className: "11th", admissionDate: "2026-07-09", batchTarget: "Special Target Batch" },

  // --- SHEET 2: Class 5th, 6th, 7th ---
  // Class V -> Entrance Batch 4th-6th Class
  { name: "Aarav", className: "5th", admissionDate: "2026-06-02", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Granth", className: "5th", admissionDate: "2026-04-21", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Mayank", className: "5th", admissionDate: "2026-07-18", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Tanisha", className: "5th", admissionDate: "2026-08-03", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Abhirag", className: "5th", admissionDate: "2026-10-02", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Bhavya", className: "5th", admissionDate: "2026-10-20", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Harsh", className: "5th", admissionDate: "2026-08-07", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Raavi", className: "5th", admissionDate: "2026-10-22", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Shivani", className: "5th", admissionDate: "2026-08-24", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Harsh Agr", className: "5th", admissionDate: "2026-10-10", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Ved", className: "5th", admissionDate: "2026-10-06", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Aryan Sh.", className: "5th", admissionDate: "2026-10-02", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Mayank (UP)", className: "5th", admissionDate: "2026-10-23", batchTarget: "Entrance Batch 4th-6th Class" },

  // Class VI -> Entrance Batch 4th-6th Class
  { name: "Aman", className: "6th", admissionDate: "2026-07-10", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Ayush", className: "6th", admissionDate: "2026-05-04", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Dhruv", className: "6th", admissionDate: "2026-04-08", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Chirag", className: "6th", admissionDate: "2026-07-01", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Krish", className: "6th", admissionDate: "2026-07-01", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Kartic", className: "6th", admissionDate: "2026-07-02", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Sandhya", className: "6th", admissionDate: "2026-10-05", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Gaurav", className: "6th", admissionDate: "2026-07-01", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Raghav", className: "6th", admissionDate: "2026-07-01", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Kapil", className: "6th", admissionDate: "2026-07-01", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Ansh", className: "6th", admissionDate: "2026-07-01", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Tina", className: "6th", admissionDate: "2026-09-02", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Mayur", className: "6th", admissionDate: "2026-10-01", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Sidhyansh", className: "6th", admissionDate: "2026-09-06", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Ayushi Kuntal", className: "6th", admissionDate: "2026-10-20", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Atav Kuntal", className: "6th", admissionDate: "2026-10-20", batchTarget: "Entrance Batch 4th-6th Class" },
  { name: "Manish Kumar", className: "6th", admissionDate: "2026-11-24", batchTarget: "Entrance Batch 4th-6th Class" },

  // Class VII -> Entrance Batch 7th-8th Class
  { name: "Aarav", className: "7th", admissionDate: "2026-06-19", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Anshul", className: "7th", admissionDate: "2026-07-01", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Ishant", className: "7th", admissionDate: "2026-07-01", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Pallavi", className: "7th", admissionDate: "2026-07-15", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Rohit", className: "7th", admissionDate: "2026-06-01", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Sakshish", className: "7th", admissionDate: "2026-09-07", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Shriyansh", className: "7th", admissionDate: "2026-07-13", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Vishal", className: "7th", admissionDate: "2026-09-07", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Pari", className: "7th", admissionDate: "2026-09-15", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Muskan", className: "7th", admissionDate: "2026-09-24", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Abhishek", className: "7th", admissionDate: "2026-09-25", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Varun Ag.", className: "7th", admissionDate: "2026-10-07", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Divya Ag.", className: "7th", admissionDate: "2026-10-20", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Kuldeep Singh", className: "7th", admissionDate: "2026-11-19", batchTarget: "Entrance Batch 7th-8th Class" },
  { name: "Prateek", className: "7th", admissionDate: "2026-11-17", batchTarget: "Entrance Batch 7th-8th Class" },

  // --- SHEET 3: UKG, 1st, 2nd, 3rd, 4th ---
  // UKG -> Btach K.G-2nd Class
  { name: "Misty", className: "UKG", admissionDate: "2026-08-01", batchTarget: "Btach K.G-2nd Class" },
  { name: "Rupakshi", className: "UKG", admissionDate: "2026-09-10", batchTarget: "Btach K.G-2nd Class" },
  { name: "Divyanshi", className: "UKG", admissionDate: "2026-09-29", batchTarget: "Btach K.G-2nd Class" },
  { name: "Himanshu", className: "UKG", admissionDate: "2026-10-22", batchTarget: "Btach K.G-2nd Class" },

  // 1st -> Btach K.G-2nd Class
  { name: "Pavitra", className: "1st", admissionDate: "2026-07-01", batchTarget: "Btach K.G-2nd Class" },
  { name: "Kartik", className: "1st", admissionDate: "2026-07-02", batchTarget: "Btach K.G-2nd Class" },
  { name: "Tanmay", className: "1st", admissionDate: "2026-07-04", batchTarget: "Btach K.G-2nd Class" },
  { name: "Vidishka", className: "1st", admissionDate: "2026-07-02", batchTarget: "Btach K.G-2nd Class" },
  { name: "Nishant", className: "1st", admissionDate: "2026-09-01", batchTarget: "Btach K.G-2nd Class" },
  { name: "Arohi", className: "1st", admissionDate: "2026-10-03", batchTarget: "Btach K.G-2nd Class" },

  // 2nd -> Btach K.G-2nd Class
  { name: "Ayan dau", className: "2nd", admissionDate: "2026-07-01", batchTarget: "Btach K.G-2nd Class" },
  { name: "Ankush", className: "2nd", admissionDate: "2026-07-01", batchTarget: "Btach K.G-2nd Class" },
  { name: "Mukul", className: "2nd", admissionDate: "2026-08-08", batchTarget: "Btach K.G-2nd Class" },
  { name: "Naitik", className: "2nd", admissionDate: "2026-09-25", batchTarget: "Btach K.G-2nd Class" },
  { name: "Anaya", className: "2nd", admissionDate: "2026-10-28", batchTarget: "Btach K.G-2nd Class" },

  // 3rd -> Batch 3rd-4th Class
  { name: "Pari (NV)", className: "3rd", admissionDate: "2026-07-16", batchTarget: "Batch 3rd-4th Class" },
  { name: "Ruhi", className: "3rd", admissionDate: "2026-10-20", batchTarget: "Batch 3rd-4th Class" },
  { name: "Ritika", className: "3rd", admissionDate: "2026-09-18", batchTarget: "Batch 3rd-4th Class" },
  { name: "Paridhi", className: "3rd", admissionDate: "2026-10-05", batchTarget: "Batch 3rd-4th Class" },
  { name: "Ayansh", className: "3rd", admissionDate: "2026-10-03", batchTarget: "Batch 3rd-4th Class" },

  // 4th -> Batch 3rd-4th Class
  { name: "Mannat", className: "4th", admissionDate: "2026-07-01", batchTarget: "Batch 3rd-4th Class" },
  { name: "Divya", className: "4th", admissionDate: "2026-07-16", batchTarget: "Batch 3rd-4th Class" },
  { name: "Shivangi", className: "4th", admissionDate: "2026-08-05", batchTarget: "Batch 3rd-4th Class" },
  { name: "Kashish", className: "4th", admissionDate: "2026-09-01", batchTarget: "Batch 3rd-4th Class" },
  { name: "Aryan", className: "4th", admissionDate: "2026-09-03", batchTarget: "Batch 3rd-4th Class" },
  { name: "Pradeep", className: "4th", admissionDate: "2026-10-22", batchTarget: "Batch 3rd-4th Class" },
  { name: "Kailash", className: "4th", admissionDate: "2026-10-01", batchTarget: "Batch 3rd-4th Class" },
  { name: "Ayush", className: "4th", admissionDate: "2026-09-03", batchTarget: "Batch 3rd-4th Class" },
  { name: "Bhavesh", className: "4th", admissionDate: "2026-11-19", batchTarget: "Batch 3rd-4th Class" },
];

export async function runEnrollment() {
  if (!supabase) {
    console.error("Supabase client not initialized");
    return;
  }

  const email = process.env.ADMIN_EMAIL || "";
  const password = process.env.ADMIN_PASSWORD || "";
  if (!email || !password) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD env vars.");

  console.log("Authenticating as Institute Admin...");
  const { error: authErr } = await supabase.auth.signInWithPassword({ email, password });
  if (authErr) {
    console.warn("Admin sign-in note:", authErr.message);
  } else {
    console.log("Authenticated as Institute Admin successfully.");
  }

  console.log(`Starting enrollment processing for ${REGISTER_ROSTER.length} registered students...`);

  // 1. Fetch batches
  const { data: batches, error: bErr } = await supabase.from("batches").select("id, name");
  if (bErr || !batches) {
    console.error("Failed to load batches:", bErr);
    return;
  }

  const batchMap: Record<string, string> = {};
  for (const b of batches) {
    batchMap[b.name.trim().toLowerCase()] = b.id;
  }

  console.log("Found batches:", Object.keys(batchMap));

  // 2. Fetch existing students
  const { data: existingStudents, error: sErr } = await supabase
    .from("students")
    .select("id, full_name, admission_no, class_name, batch_id");

  if (sErr || !existingStudents) {
    console.error("Failed to load existing students:", sErr);
    return;
  }

  console.log(`Existing students in database: ${existingStudents.length}`);

  let updatedCount = 0;
  let newlyEnrolledCount = 0;
  let nextAdmNumber = 82;

  // Track matched existing student IDs to prevent double assignment
  const matchedStudentIds = new Set<string>();

  for (const reg of REGISTER_ROSTER) {
    const targetBatchId =
      batchMap[reg.batchTarget.toLowerCase()] ||
      batches.find((b) => b.name.toLowerCase().includes(reg.batchTarget.toLowerCase().slice(0, 8)))?.id;

    if (!targetBatchId) {
      console.warn(`Target batch not found for: ${reg.batchTarget}`);
      continue;
    }

    // Attempt match with existing students
    const regNormName = reg.name.toLowerCase().replace(/[^a-z]/g, "");

    const matched = existingStudents.find((s) => {
      if (matchedStudentIds.has(s.id)) return false;
      const existNorm = s.full_name.toLowerCase().replace(/[^a-z]/g, "");
      return (
        existNorm === regNormName ||
        existNorm.startsWith(regNormName) ||
        regNormName.startsWith(existNorm) ||
        (reg.className && s.class_name && s.class_name.toLowerCase().includes(reg.className.toLowerCase()) && existNorm.slice(0, 3) === regNormName.slice(0, 3))
      );
    });

    if (matched) {
      matchedStudentIds.add(matched.id);
      const { error: updErr } = await supabase
        .from("students")
        .update({
          class_name: reg.className,
          batch_id: targetBatchId,
          batch_name: reg.batchTarget,
        })
        .eq("id", matched.id);

      if (!updErr) updatedCount++;
    } else {
      // Create new student admission
      const admNo = `PC-2025-${String(nextAdmNumber).padStart(4, "0")}`;
      nextAdmNumber++;

      const { data: newStud, error: insErr } = await supabase
        .from("students")
        .insert({
          full_name: reg.name,
          admission_no: admNo,
          class_name: reg.className,
          batch_id: targetBatchId,
          batch_name: reg.batchTarget,
          status: "active",
          institute_id: INSTITUTE_ID,
          created_at: reg.admissionDate ? `${reg.admissionDate}T10:00:00Z` : new Date().toISOString(),
        })
        .select()
        .single();

      if (!insErr && newStud) {
        newlyEnrolledCount++;
      } else if (insErr) {
        console.error(`Error enrolling ${reg.name}:`, insErr.message);
      }
    }
  }

  console.log(`Enrollment Complete! Updated existing: ${updatedCount}, Newly enrolled: ${newlyEnrolledCount}`);

  // 3. Update student count for all 7 batches
  for (const b of batches) {
    const { count } = await supabase
      .from("students")
      .select("*", { count: "exact", head: true })
      .eq("batch_id", b.id)
      .eq("status", "active");

    await supabase
      .from("batches")
      .update({ student_count: count || 0 })
      .eq("id", b.id);

    console.log(`Batch "${b.name}": ${count || 0} enrolled students`);
  }
}

if (process.argv[1]?.includes("enrollRegisterRoster")) {
  runEnrollment().then(() => process.exit(0));
}
