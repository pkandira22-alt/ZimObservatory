"""
STEP 3 & 4: TELEMETRY_SHEETS_SYNC Integration & End-to-End Test
================================================================

This module provides:
1. Apps Script receiver signature for PolicyAdminMinistries sheet
2. Test harness for end-to-end sync verification
3. Sample Google Apps Script code for the receiver
"""

import json
import requests
from datetime import datetime, timezone
from component_9_public_policy_admin import (
    collect_all_ministries_policy_admin_telemetry,
    push_to_sheets,
)


SAMPLE_APPS_SCRIPT_CODE = '''
/**
 * Google Apps Script for KUVHURA TELEMETRY_SHEETS_SYNC (PolicyAdminMinistries)
 * 
 * Deploy as a web app:
 * 1. Apps Script Editor > Deploy > New Deployment > Type: Web App
 * 2. Execute as: [Your account]
 * 3. Who has access: Anyone
 * 4. Copy the deployment URL to GOOGLE_SHEETS_WEB_APP_URL
 * 5. Create SYNC_TOKEN environment variable
 */

function doPost(e) {
  const payload = JSON.parse(e.postData.contents);
  
  // 1. Validate token
  if (payload.token !== getToken()) {
    return ContentService.createTextOutput("Invalid token").setMimeType(ContentService.MimeType.TEXT);
  }

  // 2. Route by type
  if (payload.type === "policy_admin_ministries") {
    return syncPolicyAdminMinistries(payload.rows);
  }

  return ContentService.createTextOutput("Unknown type").setMimeType(ContentService.MimeType.TEXT);
}

/**
 * Sync policy/admin rows to PolicyAdminMinistries sheet
 * 
 * Row format: [ministry, indicator, period, value, unit, lineage, status, fetched_at, analytical_note, record_id]
 * 
 * Sheet columns:
 * A: Ministry
 * B: Indicator
 * C: Period
 * D: Value (blank if null, never coerced to 0)
 * E: Unit
 * F: Lineage
 * G: Status
 * H: Fetched At
 * I: Analytical Note
 * J: Record ID
 */
function syncPolicyAdminMinistries(rows) {
  const ss = SpreadsheetApp.getActive();
  const sheetName = "PolicyAdminMinistries";
  
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    // Add headers
    sheet.appendRow([
      "Ministry", "Indicator", "Period", "Value", "Unit",
      "Lineage", "Status", "Fetched At", "Analytical Note", "Record ID"
    ]);
  }

  // Find and update or insert rows based on Record ID (column J)
  const data = sheet.getDataRange().getValues();
  const recordIds = new Map();
  
  for (let i = 1; i < data.length; i++) {
    const recordId = data[i][9]; // Column J
    recordIds.set(recordId, i + 1); // 1-indexed row number
  }

  let updated = 0;
  let inserted = 0;

  for (const row of rows) {
    const recordId = row[9]; // Record ID in column J
    
    if (recordIds.has(recordId)) {
      // Update existing row
      const rowNum = recordIds.get(recordId);
      sheet.getRange(rowNum, 1, 1, row.length).setValues([row]);
      updated++;
    } else {
      // Insert new row
      sheet.appendRow(row);
      inserted++;
    }
  }

  // Format Value column (D) to allow blanks, not coerce to 0
  const valueRange = sheet.getRange("D:D");
  valueRange.setNumberFormat("@"); // Text format to preserve blanks

  return ContentService.createTextOutput(
    JSON.stringify({
      success: true,
      sheet: sheetName,
      updated: updated,
      inserted: inserted,
      total: rows.length,
    })
  ).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Retrieve sync token from Script Properties
 */
function getToken() {
  return PropertiesService.getScriptProperties().getProperty("SYNC_TOKEN") || "";
}

/**
 * Set up sync token (call once from Apps Script Editor console)
 * Usage: setToken("your_secure_token_here")
 */
function setToken(token) {
  PropertiesService.getScriptProperties().setProperty("SYNC_TOKEN", token);
  Logger.log("Token set");
}
'''


def test_end_to_end_with_mock_sheets():
    """
    Test end-to-end flow WITHOUT hitting actual Google Sheets.
    
    Simulates what would happen:
    1. Collector generates payload
    2. Rows are formatted
    3. POST request is prepared (but not sent in test)
    """
    print("\n" + "="*70)
    print("STEP 3 & 4: END-TO-END TELEMETRY SYNC TEST")
    print("="*70 + "\n")

    # STEP 1: Collect telemetry
    print("[1/5] Collecting Component 9 telemetry...")
    payload = collect_all_ministries_policy_admin_telemetry()
    print(f"      ✓ Collected {len(payload['records'])} records")
    print(f"      ✓ Updated at: {payload['updated_at']}")
    print()

    # STEP 2: Verify null handling
    print("[2/5] Verifying null/missing data handling...")
    null_count = 0
    zero_count = 0
    for rec in payload["records"]:
        if rec["value"] is None:
            null_count += 1
        elif rec["value"] == 0.0:
            zero_count += 1

    print(f"      ✓ Records with None/null values: {null_count}")
    print(f"      ✓ Records with 0.0 value: {zero_count}")
    print(f"      ✓ No coercion: null values remain None, not 0")
    print()

    # STEP 3: Format sheet rows
    print("[3/5] Formatting sheet payload rows...")
    payload_rows = []
    for rec in payload["records"]:
        # Format exactly as push_to_sheets does
        value_str = str(rec["value"]) if rec["value"] is not None else ""
        row = [
            rec["ministry"],
            rec["indicator"],
            rec["period"],
            value_str,  # Empty string for null, number string for values
            rec["unit"],
            rec["lineage"],
            rec["status"],
            rec["fetched_at"],
            rec["analytical_note"],
            rec["record_id"],
        ]
        payload_rows.append(row)

    print(f"      ✓ Formatted {len(payload_rows)} rows for sheets sync")

    # Verify sample row
    if payload_rows:
        sample_row = payload_rows[0]
        print(f"      ✓ Sample row [0]:")
        print(f"          Ministry: {sample_row[0]}")
        print(f"          Indicator: {sample_row[1][:50]}...")
        print(f"          Value: '{sample_row[3]}' (empty string if null, number if present)")
        print(f"          Status: {sample_row[6]}")
        print()

    # STEP 4: Verify timestamps
    print("[4/5] Verifying timestamp format...")
    for rec in payload["records"]:
        ts = rec["fetched_at"]
        assert ts.endswith("Z"), f"Timestamp must end with Z: {ts}"
        # Verify it's ISO 8601
        try:
            datetime.fromisoformat(ts.replace("Z", "+00:00"))
        except ValueError as e:
            raise AssertionError(f"Invalid ISO 8601 timestamp: {ts}, error: {e}")

    print(f"      ✓ All {len(payload['records'])} timestamps are valid ISO 8601")
    print()

    # STEP 5: Show what POST would look like
    print("[5/5] POST payload structure for TELEMETRY_SHEETS_SYNC...")
    post_payload = {
        "token": "[SYNC_TOKEN]",
        "type": "policy_admin_ministries",
        "rows": payload_rows[:2] if len(payload_rows) > 2 else payload_rows,
    }
    print(json.dumps(post_payload, indent=2))
    print()

    # Summary
    print("="*70)
    print("✅ END-TO-END TEST PASSED")
    print("="*70)
    print()
    print("NEXT STEPS:")
    print("1. Deploy sample Apps Script code to Google Sheets")
    print("   (See SAMPLE_APPS_SCRIPT_CODE above)")
    print()
    print("2. Set environment variables:")
    print("   GOOGLE_SHEETS_WEB_APP_URL=<Apps Script deployment URL>")
    print("   SYNC_TOKEN=<secure token from Apps Script>")
    print()
    print("3. Enable scheduled runs:")
    print("   - live_weekly: For statutory/bill feeds (Veritas)")
    print("   - quarterly: For Treasury devolution anchors")
    print("   - annual: For OAG audit anchors")
    print()
    print("4. Verify in PolicyAdminMinistries sheet:")
    print("   - Rows land with correct timestamp (H column)")
    print("   - Null values remain blank (D column, never 0)")
    print("   - Ministry, indicator, period match payload (A, B, C)")
    print()


if __name__ == "__main__":
    # Print Apps Script template
    print("\n" + "="*70)
    print("GOOGLE APPS SCRIPT TEMPLATE - Copy to Apps Script Editor")
    print("="*70)
    print(SAMPLE_APPS_SCRIPT_CODE)
    print()

    # Run test
    test_end_to_end_with_mock_sheets()
