// ============================================================================
// BAROLO & FRIENDS - MASTER TEMPLATE & JSON BRIDGE (v3)
// ============================================================================

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🍷 Barolo & Friends App')
    .addItem('1. Crea / Formatta Struttura Master', 'setupMasterTemplate')
    .addSeparator()
    .addItem('2. Sincronizza Nuove Risposte da Form', 'syncNewResponses')
    .addItem('3. Aggiorna Report & Verifica JSON', 'updateReportAndPreview')
    .addItem('4. Sync Masterclass Wine Metadata', 'syncMasterclassWineMetadata')
    .addItem('5. Genera / Aggiorna Slug Analytics', 'syncSlugsForAnalytics')
    .addItem('6. Aggiorna Dashboard Analytics', 'buildAnalyticsDashboard')
    .addItem('7. Sync Bio e Loghi da Database', 'syncFromDatabase')
    .addToUi();
}

function onEdit(e) {
  if (!e || !e.range) return;
  const sheet = e.range.getSheet();
  const sheetName = sheet.getName();

  if (sheetName === 'Producers' || sheetName === 'Wines') {
    generateReportSheet();
    return;
  }

  if (sheetName === 'Masterclasses') {
    const colMap = getSheetHeaderMap_(sheet);
    const wineryCol = colMap.wineryname;
    const wineCol = colMap.winename;
    if (!wineryCol && !wineCol) return;

    const startCol = e.range.getColumn();
    const endCol = e.range.getLastColumn();
    const startRow = e.range.getRow();
    const endRow = e.range.getLastRow();

    const touchesWinery = wineryCol && startCol <= wineryCol && endCol >= wineryCol;
    const touchesWine = wineCol && startCol <= wineCol && endCol >= wineCol;

    if (endRow >= 2 && (touchesWinery || touchesWine)) {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const { winesLookup, producersOrganic } = buildMasterclassLookups_(ss);
      for (let r = Math.max(2, startRow); r <= endRow; r++) {
        autofillMasterclassRow_(sheet, r, colMap, winesLookup, producersOrganic, true);
      }
    }
  }
}

// ============================================================================
// 1. GENERATORE MASTER TEMPLATE
// ============================================================================
function setupMasterTemplate() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const specs = [
    {
      name: 'Event_Info',
      tabColor: '#7A1528',
      headerColor: '#7A1528',
      rowAltColor: '#FCEFF1',
      centerCols: [],
      headers: ['key', 'value', 'note'],
      widths: [180, 380, 320],
      sampleRows: [
        ['sourceSheetUrl', '', 'INCOLLA QUI il link del Google Sheet con le risposte del Form'],
        ['databaseSheetUrl', '', 'INCOLLA QUI il link del Google Sheet DATABASE - Barolo & Friends App'],
        ['title', 'Barolo & Friends', 'Titolo principale evento'],
        ['city', 'Oslo', 'Città evento'],
        ['country', 'Norway', 'Paese evento'],
        ['date', '2026-08-31', 'Formato YYYY-MM-DD'],
        ['dateLabel', 'August 31st, 2026', 'Data leggibile in inglese'],
        ['venue', 'Gamle Logen, Grev Wedels plass 2, Oslo', 'Indirizzo location'],
        ['hoursTrade', '13:00 - 16:00', 'Orario Trade'],
        ['hoursConsumers', '16:45 - 20:00', 'Orario Wine Lovers'],
        ['ticketsUrl', '', 'Link acquisto biglietti consumers (a pagamento)'],
        ['tradeUrl', '', 'Link registrazione gratuita Trade / professionisti'],
        ['territoryMapPdfUrl', '', 'Link PDF mappa territorio (opzionale)'],
        ['floorPlanImage', 'assets/floorplan.webp', 'Percorso locale o URL mappa'],
        ['logoBaseUrl', 'assets/logos/', 'Cartella o URL base per i loghi cantine (es. https://.../loghi/)'],
        ['partnerLogoBaseUrl', '', 'Cartella o URL base per i loghi partner (es. https://.../partner-logos/)']
      ]
    },
    {
      name: 'Producers',
      tabColor: '#0D47A1',
      headerColor: '#0D47A1',
      rowAltColor: '#E8F0FE',
      centerCols: [1, 4, 8], // table, province, organic
      headers: [
        'table', 'name', 'city', 'province', 'region', 'production', 'bio',
        'organic', 'certification', 'marketStatus', 'importerName',
        'hospitality', 'logoUrl', 'website', 'contactName', 'contactRole', 'contactEmail'
      ],
      widths: [70, 210, 145, 75, 100, 210, 260, 75, 150, 110, 160, 185, 160, 185, 150, 140, 195]
    },
    {
      name: 'Wines',
      tabColor: '#6A1B9A',
      headerColor: '#6A1B9A',
      rowAltColor: '#F3E5F5',
      centerCols: [3, 4, 5, 7, 8],
      headers: ['producerName', 'name', 'vintage', 'color', 'style', 'denomination', 'organic', 'servingOrder'],
      widths: [210, 330, 75, 90, 100, 195, 75, 105]
    },
{
      name: 'Masterclasses',
      tabColor: '#1B5E20',
      headerColor: '#1B5E20',
      rowAltColor: '#E8F5E9',
      centerCols: [6, 9, 10, 11, 13], // servingOrder, vintage, color, style, organic
      headers: [
        'title', 'time', 'room', 'speaker', 'target', 'servingOrder',
        'wineryName', 'wineName', 'vintage', 'color', 'style', 'denomination', 'organic', 'technicalSheet'
      ],
      widths: [240, 120, 160, 180, 150, 100, 210, 280, 80, 95, 100, 180, 80, 220]
    },
    {
      name: 'Partners',
      tabColor: '#BF360C',
      headerColor: '#BF360C',
      rowAltColor: '#FBE9E7',
      centerCols: [],
      headers: ['sectionTitle', 'name', 'description', 'website', 'logoUrl'],
      widths: [200, 200, 320, 200, 180]
    },
    {
      name: 'Report',
      tabColor: '#004D40',
      headerColor: '#004D40',
      rowAltColor: '#E0F2F1',
      centerCols: [2, 3, 4, 5],
      headers: ['Cantina', 'Tavolo', 'Vini', 'Senza Annata', 'Status', 'Note / Azioni Richieste'],
      widths: [230, 90, 80, 110, 115, 340]
    }
  ];

  specs.forEach((spec) => {
    let sheet = ss.getSheetByName(spec.name);
    if (!sheet) sheet = ss.insertSheet(spec.name);

    sheet.setTabColor(spec.tabColor);

    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, spec.headers.length).setValues([spec.headers]);
      if (spec.sampleRows && spec.sampleRows.length > 0) {
        sheet.getRange(2, 1, spec.sampleRows.length, spec.headers.length).setValues(spec.sampleRows);
      }
    } else if (spec.name === 'Producers' || spec.name === 'Wines' || spec.name === 'Event_Info') {
      sheet.getRange(1, 1, 1, spec.headers.length).setValues([spec.headers]);
    }

    formatSheetLayout(sheet, spec.headers.length, spec.headerColor, spec.rowAltColor, spec.widths, spec.centerCols);
  });

  // Convalida dati su Wines!A2:A800 collegata a Producers!B2:B300
  const prodSheet = ss.getSheetByName('Producers');
  const winesSheet = ss.getSheetByName('Wines');
  if (prodSheet && winesSheet) {
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInRange(prodSheet.getRange('B2:B300'), true)
      .setAllowInvalid(true)
      .build();
    winesSheet.getRange('A2:A800').setDataValidation(rule);
    const mcSheet = ss.getSheetByName('Masterclasses');
  if (prodSheet && mcSheet) {
    const mcRule = SpreadsheetApp.newDataValidation()
      .requireValueInRange(prodSheet.getRange('B2:B300'), true)
      .setAllowInvalid(true)
      .build();
    mcSheet.getRange('G2:G200').setDataValidation(mcRule);
    const colorRule = SpreadsheetApp.newDataValidation().requireValueInList(['red', 'white', 'sparkling', 'rose'], true).build();
  const styleRule = SpreadsheetApp.newDataValidation().requireValueInList(['Still', 'Sparkling'], true).build();
  const boolRule = SpreadsheetApp.newDataValidation().requireValueInList(['TRUE', 'FALSE'], true).build();

  if (winesSheet) {
    winesSheet.getRange('D2:D800').setDataValidation(colorRule);
    winesSheet.getRange('E2:E800').setDataValidation(styleRule);
    winesSheet.getRange('G2:G800').setDataValidation(boolRule);
  }
  if (mcSheet) {
    mcSheet.getRange('J2:J200').setDataValidation(colorRule);
    mcSheet.getRange('K2:K200').setDataValidation(styleRule);
    mcSheet.getRange('M2:M200').setDataValidation(boolRule);
  }
  }
  }

  const defaultSheet = ss.getSheetByName('Foglio1') || ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1 && defaultSheet.getLastRow() === 0) {
    ss.deleteSheet(defaultSheet);
  }

  generateReportSheet();

  const eventSheet = ss.getSheetByName('Event_Info');
  if (eventSheet) {
    eventSheet.getRange('B2')
      .setBackground('#FFFF00')
      .setBorder(true, true, true, true, false, false, '#7A1528', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    ss.setActiveSheet(eventSheet);
  }

  SpreadsheetApp.getUi().alert('Master Template aggiornato!');
}

function formatSheetLayout(sheet, numCols, headerColor, rowAltColor, widths, centerCols) {
  sheet.setFrozenRows(1);
  const maxRows = Math.max(sheet.getMaxRows(), 60);

  const fullRange = sheet.getRange(1, 1, maxRows, numCols);
  fullRange.setVerticalAlignment('middle').setWrap(true);

  const headerRange = sheet.getRange(1, 1, 1, numCols);
  headerRange
    .setBackground(headerColor)
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setHorizontalAlignment('left');
  sheet.setRowHeight(1, 34);

  (centerCols || []).forEach((colIdx) => {
    sheet.getRange(1, colIdx, maxRows, 1).setHorizontalAlignment('center');
  });

  sheet.getBandings().forEach((b) => b.remove());
  const banding = fullRange.applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY);
  banding.setHeaderRowColor(headerColor);
  banding.setFirstRowColor('#FFFFFF');
  banding.setSecondRowColor(rowAltColor);

  if (!sheet.getFilter()) headerRange.createFilter();
  sheet.autoResizeColumns(1, numCols);
  for (let c = 1; c <= numCols; c++) {
    const w = sheet.getColumnWidth(c);
    if (w > 320) sheet.setColumnWidth(c, 320);
    else sheet.setColumnWidth(c, w + 12);
  }
}

function applyConditionalFormatting(ss) {
  const prodSheet = ss.getSheetByName('Producers');
  if (prodSheet) {
    const lastP = Math.max(prodSheet.getLastRow(), 2);
    const rules = [];

    // Giallo fluo indipendente dalla lingua sulle righe attive per table(A), bio(G), logoUrl(M), contactRole(P)
    if (prodSheet.getLastRow() >= 2) {
      rules.push(
        SpreadsheetApp.newConditionalFormatRule()
          .whenCellEmpty()
          .setBackground('#FFFF00')
          .setRanges([
            prodSheet.getRange(2, 1, lastP - 1, 1),  // table
            prodSheet.getRange(2, 7, lastP - 1, 1),  // bio
            prodSheet.getRange(2, 13, lastP - 1, 1), // logoUrl
            prodSheet.getRange(2, 16, lastP - 1, 1)  // contactRole
          ])
          .build()
      );
    }

    rules.push(
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('TRUE').setBackground('#C8E6C9').setFontColor('#1B5E20').setBold(true).setRanges([prodSheet.getRange('H2:H300')]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('FALSE').setBackground('#ECEFF1').setFontColor('#546E7A').setRanges([prodSheet.getRange('H2:H300')]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Seeking').setBackground('#FFE082').setFontColor('#5D4037').setRanges([prodSheet.getRange('J2:J300')]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Imported').setBackground('#C8E6C9').setFontColor('#1B5E20').setRanges([prodSheet.getRange('J2:J300')]).build()
    );
    prodSheet.setConditionalFormatRules(rules);
  }

  const winesSheet = ss.getSheetByName('Wines');
  if (winesSheet) {
    const lastW = Math.max(winesSheet.getLastRow(), 2);
    const colorRange = winesSheet.getRange('D2:D800');
    const rules = [
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('red').setBackground('#FFCDD2').setFontColor('#7A1528').setRanges([colorRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('white').setBackground('#FFF9C4').setFontColor('#827717').setRanges([colorRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('sparkling').setBackground('#E0E0E0').setFontColor('#212121').setRanges([colorRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('rose').setBackground('#F8BBD0').setFontColor('#880E4F').setRanges([colorRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('TRUE').setBackground('#C8E6C9').setFontColor('#1B5E20').setRanges([winesSheet.getRange('G2:G800')]).build()
    ];
    if (winesSheet.getLastRow() >= 2) {
      rules.push(
        SpreadsheetApp.newConditionalFormatRule()
          .whenCellEmpty()
          .setBackground('#FFCDD2')
          .setRanges([winesSheet.getRange(2, 3, lastW - 1, 1)])
          .build()
      );
    }
    winesSheet.setConditionalFormatRules(rules);
  }
  const mcSheet = ss.getSheetByName('Masterclasses');
  if (mcSheet) {
    const mcColorRange = mcSheet.getRange('J2:J200');
    const mcRules = [
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('red').setBackground('#FFCDD2').setFontColor('#7A1528').setRanges([mcColorRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('white').setBackground('#FFF9C4').setFontColor('#827717').setRanges([mcColorRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('sparkling').setBackground('#E0E0E0').setFontColor('#212121').setRanges([mcColorRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('rose').setBackground('#F8BBD0').setFontColor('#880E4F').setRanges([mcColorRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('TRUE').setBackground('#C8E6C9').setFontColor('#1B5E20').setRanges([mcSheet.getRange('M2:M200')]).build()
    ];
    mcSheet.setConditionalFormatRules(mcRules);
  }

  const reportSheet = ss.getSheetByName('Report');
  if (reportSheet) {
    const rules = [
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('MANCA').setBackground('#FFCDD2').setFontColor('#B71C1C').setBold(true).setRanges([reportSheet.getRange('B7:B300')]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('OK').setBackground('#C8E6C9').setFontColor('#1B5E20').setBold(true).setRanges([reportSheet.getRange('F7:F300')]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextContains('Manca').setBackground('#FFF9C4').setFontColor('#7A4F01').setRanges([reportSheet.getRange('F7:F300')]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextContains('Nessun vino').setBackground('#FFCDD2').setFontColor('#B71C1C').setBold(true).setRanges([reportSheet.getRange('F7:F300')]).build()
    ];
    reportSheet.setConditionalFormatRules(rules);
  }
}

// ============================================================================
// 2. ENDPOINT WEB APP & REPORT
// ============================================================================
function doGet(e) {
  const sheetId = e && e.parameter && e.parameter.sheet ? String(e.parameter.sheet).trim() : '';
  const payload = buildAppJson(sheetId);
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}


function updateReportAndPreview() {
  generateReportSheet();
  const payload = buildAppJson();
  SpreadsheetApp.getUi().alert(
    `Report aggiornato!\n\n` +
    `- Cantine: ${payload.wineries.length}\n` +
    `- Vini al banco: ${payload.wineries.reduce((s, w) => s + w.wines.length, 0)}\n` +
    `- Masterclasses: ${payload.masterclasses.length}\n` +
    `- Sezioni Partner: ${payload.partnerSections.length}`
  );
}

function generateReportSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const reportSheet = ss.getSheetByName('Report');
  if (!reportSheet) return;

  const producers = readTableSheet(ss.getSheetByName('Producers'));
  const wines = readTableSheet(ss.getSheetByName('Wines'));

  const winesByProd = {};
  wines.forEach((w) => {
    const k = slugify(w.producerName);
    if (!k) return;
    if (!winesByProd[k]) winesByProd[k] = [];
    winesByProd[k].push(w);
  });

  let missingTables = 0;
  let missingBio = 0;
  let totalMissingVintage = 0;
  let importedCount = 0;
  let seekingCount = 0;

  const detailRows = producers.map((p) => {
    const k = slugify(p.name);
    const pWines = winesByProd[k] || [];
    const missingV = pWines.filter((w) => !cleanText(w.vintage) && /\bDOCG?\b/i.test(w.name)).length;

    const notes = [];
    if (p.table === '' || p.table === null || p.table === undefined) {
      missingTables++;
      notes.push('Manca tavolo');
    }
    if (!cleanText(p.bio)) {
      missingBio++;
      notes.push('Manca bio');
    }
    if (!cleanText(p.logoUrl)) notes.push('Manca logo');
    if (pWines.length === 0) notes.push('Nessun vino');
    if (missingV > 0) {
      totalMissingVintage += missingV;
      notes.push(`${missingV} DOC/DOCG senza annata`);
    }

    if (p.marketStatus === 'Imported') importedCount++;
    else if (p.marketStatus === 'Seeking') seekingCount++;

    return [
      p.name || '',
      p.table !== '' && p.table != null ? p.table : 'MANCA',
      pWines.length,
      missingV,
      p.marketStatus || '-',
      notes.length > 0 ? notes.join(' • ') : 'OK'
    ];
  });

  reportSheet.clearContents();
  reportSheet.getRange('A1:F1').setValues([['RIEPILOGO STATISTICHE APP', '', '', '', '', '']]);
  reportSheet.getRange('A2:F4').setValues([
    ['Totale Cantine', producers.length, 'Imported', importedCount, 'Tavoli mancanti', missingTables],
    ['Totale Vini', wines.length, 'Seeking', seekingCount, 'Bio mancanti', missingBio],
    ['Vini DOC/DOCG senza annata', totalMissingVintage, '', '', '', '']
  ]);

  reportSheet.getRange('A6:F6').setValues([['Cantina', 'Tavolo', 'Vini', 'Senza Annata', 'Status', 'Note / Azioni Richieste']]);
  if (detailRows.length > 0) {
    reportSheet.getRange(7, 1, detailRows.length, 6).setValues(detailRows);
  }
  applyConditionalFormatting(ss);
}

function buildAppJson(optionalSheetId) {
  const ss = optionalSheetId
    ? SpreadsheetApp.openById(optionalSheetId)
    : SpreadsheetApp.getActiveSpreadsheet();
  const eventMap = readKeyValueSheet(ss.getSheetByName('Event_Info'));
  const logoBaseUrl = eventMap.logoBaseUrl || 'assets/logos/';
  const partnerLogoBaseUrl = eventMap.partnerLogoBaseUrl || '';

  const producersRows = readTableSheet(ss.getSheetByName('Producers'));
  const winesRows = readTableSheet(ss.getSheetByName('Wines'));
  const mcRows = readTableSheet(ss.getSheetByName('Masterclasses'));
  const partnerRows = readTableSheet(ss.getSheetByName('Partners'));

  const getFieldCI = (rowObj, normalizedKey) => {
    const found = Object.entries(rowObj).find(
      ([k]) => cleanText(k).toLowerCase().replace(/\s+/g, '') === normalizedKey
    );
    return found ? cleanText(found[1]) : '';
  };

  const winesByProducer = {};
  let wineCounter = 1;
  winesRows.forEach((row) => {
    const pKey = slugify(row.producerName);
    if (!pKey || !row.name) return;
    if (!winesByProducer[pKey]) winesByProducer[pKey] = [];
    winesByProducer[pKey].push({
      id: `wine-${wineCounter++}`,
      name: String(row.name).trim(),
      vintage: String(row.vintage || '').trim(),
      color: String(row.color || 'red').trim().toLowerCase(),
      style: String(row.style || 'Still').trim(),
      denomination: String(row.denomination || '').trim(),
      organic: toBool(row.organic),
      servingOrder: Number(row.servingOrder) || 99
    });
  });

  const wineries = producersRows
    .filter((row) => row.name)
    .map((row, idx) => {
      const slug = slugify(row.name);
      const pWines = (winesByProducer[slug] || []).sort((a, b) => a.servingOrder - b.servingOrder);

      return {
        id: `w-${slug || idx + 1}`,
        table: row.table !== '' && row.table != null ? Number(row.table) : null,
        name: String(row.name).trim(),
        city: String(row.city || '').trim(),
        province: String(row.province || '').trim(),
        region: String(row.region || 'Piedmont').trim(),
        production: String(row.production || '').trim(),
        bio: String(row.bio || '').trim(),
        certification: String(row.certification || '').trim(),
        marketStatus: String(row.marketStatus || '').trim(),
        importerName: String(row.importerName || '').trim(),
        organic: toBool(row.organic),
        hospitality: String(row.hospitality || '')
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
        logoUrl: resolveLogoUrl(row.logoUrl, logoBaseUrl),
        website: ensureHttps(row.website),
        contact: {
          name: String(row.contactName || '').trim(),
          role: String(row.contactRole || '').trim(),
          email: String(row.contactEmail || '').trim().toLowerCase()
        },
        wines: pWines
      };
    });

  const mcMap = {};
  let mcWineCounter = 1;
  mcRows.forEach((row) => {
    const title = String(row.title || '').trim();
    if (!title) return;
    const mcKey = slugify(title);
    if (!mcMap[mcKey]) {
      mcMap[mcKey] = {
        id: mcKey,
        title,
        time: String(row.time || '').trim(),
        room: String(row.room || '').trim(),
        speaker: String(row.speaker || '').trim(),
        target: String(row.target || '').trim(),
        wines: []
      };
    }
    if (row.wineName) {
      const matchedWinery = wineries.find((w) => slugify(w.name) === slugify(row.wineryName));
      const rawName = String(row.wineName).trim();
      const autoParsed = formatWineVba62Full(rawName);
      const rawTech = getFieldCI(row, 'technicalsheet');
      const technicalSheet = /^https:\/\//i.test(rawTech) ? rawTech : '';

      const wineItem = {
        servingOrder: Number(row.servingOrder) || mcMap[mcKey].wines.length + 1,
        wineId: `mc-wine-${mcWineCounter++}`,
        wineryId: matchedWinery ? matchedWinery.id : '',
        wineryName: String(row.wineryName || '').trim(),
        wineName: rawName,
        vintage: String(row.vintage || autoParsed.vintage || '').trim(),
        color: String(row.color || autoParsed.color || 'red').trim().toLowerCase(),
        style: String(row.style || autoParsed.style || 'Still').trim(),
        denomination: String(row.denomination || autoParsed.denomination || '').trim(),
        organic: row.organic !== '' && row.organic != null ? toBool(row.organic) : (matchedWinery ? matchedWinery.organic : false)
      };
      if (technicalSheet) wineItem.technicalSheet = technicalSheet;
      mcMap[mcKey].wines.push(wineItem);
    }
  });

  const partnerMap = {};
  let partnerCounter = 1;
  partnerRows.forEach((row) => {
    const pName = getFieldCI(row, 'name');
    if (!pName) return;
    const secTitle = getFieldCI(row, 'sectiontitle') || 'Partners';
    const pDesc = getFieldCI(row, 'description');
    const pWeb = getFieldCI(row, 'website');
    const pLogo = getFieldCI(row, 'logourl');

    if (!partnerMap[secTitle]) {
      partnerMap[secTitle] = { id: slugify(secTitle), title: secTitle, items: [] };
    }
    partnerMap[secTitle].items.push({
      id: `p-${partnerCounter++}`,
      sectionTitle: secTitle,
      name: pName,
      description: pDesc,
      website: ensureHttps(pWeb),
      logoUrl: resolveLogoUrl(pLogo, partnerLogoBaseUrl || logoBaseUrl)
    });
  });

  return {
    event: {
      id: buildCleanEventId_(eventMap),
      title: eventMap.title || 'Barolo & Friends',
      city: eventMap.city || '',
      country: eventMap.country || '',
      date: eventMap.date || '',
      dateLabel: eventMap.dateLabel || '',
      venue: eventMap.venue || '',
      hours: {
        trade: eventMap.hoursTrade || '',
        consumers: eventMap.hoursConsumers || ''
      },
      ticketsUrl: eventMap.ticketsUrl || '',
      tradeUrl: eventMap.tradeUrl || '',
      territoryMapPdfUrl: eventMap.territoryMapPdfUrl || '',
      floorPlanImage: eventMap.floorPlanImage || 'assets/floorplan.webp',
      logoBaseUrl,
      partnerLogoBaseUrl
    },
    wineries,
    masterclasses: Object.values(mcMap),
    partnerSections: Object.values(partnerMap)
  };
}

// ============================================================================
// 3. SINCRONIZZAZIONE INCREMENTALE
// ============================================================================
function syncNewResponses() {
  const targetSs = SpreadsheetApp.getActiveSpreadsheet();
  const eventMap = readKeyValueSheet(targetSs.getSheetByName('Event_Info'));
  const sourceUrlOrId = eventMap.sourceSheetUrl;

  if (!sourceUrlOrId) {
    SpreadsheetApp.getUi().alert('Incolla prima il link del Google Sheet delle risposte in Event_Info (cella B2).');
    return;
  }

  const sourceId = extractSpreadsheetId(sourceUrlOrId);
  if (!sourceId) {
    SpreadsheetApp.getUi().alert('Link non valido in Event_Info (cella B2).');
    return;
  }

  const sourceSs = SpreadsheetApp.openById(sourceId);
  const sourceSheet = sourceSs.getSheetByName('Risposte del modulo 1') || sourceSs.getSheets()[0];
  const values = sourceSheet.getDataRange().getValues();
  if (values.length < 2) return;

  const headers = values[0].map((h) => String(h).toLowerCase());
  const findColPriority = (patterns) => {
    for (const p of patterns) {
      const idx = headers.findIndex((h) => h.includes(p));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const cName = findColPriority(['nome azienda', 'cantina', 'ragione']);
  const cCity = findColPriority(['comune', 'città', 'citta']);
  const cProv = findColPriority(['provincia', 'prov']);
  const cEmail = headers.findIndex((h) => (h.trim() === 'e-mail' || h.trim() === 'email') && !h.includes('referente'));
  const cWeb = findColPriority(['sito web', 'sito']);
  const cBottles = findColPriority(['bottiglie prodotte', 'bottiglie']);
  const cHectares = findColPriority(['ettari vitati', 'ettari']);
  const cBio = findColPriority(['azienda certificata biologica', 'certifica']);
  const cServices = findColPriority(['la nostra struttura comprende', 'servizi']);
  const cImpStatus = findColPriority(['importazione']);
  const cImpName = findColPriority(['nome importatore', 'se importate specificare']);
  const cRefName = findColPriority(['nominativo del referente']);

  const wineCols = [];
  headers.forEach((h, idx) => {
    if (/referenza n\.[1-6]$/.test(h.trim())) wineCols.push(idx);
  });

  const prodSheet = targetSs.getSheetByName('Producers');
  const winesSheet = targetSs.getSheetByName('Wines');

  const existingProducers = new Set(
    readTableSheet(prodSheet).map((r) => slugify(r.name)).filter(Boolean)
  );

  const newProducers = [];
  const newWines = [];

  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const rawName = cleanText(row[cName]);
    if (!rawName) continue;

    const name = cleanWineryName(rawName);
    const slug = slugify(name);
    if (existingProducers.has(slug)) continue;
    existingProducers.add(slug);

    const city = formatCityName(cleanText(row[cCity]));
    const province = cleanText(row[cProv]).toUpperCase();
    const production = formatProduction(cleanText(row[cBottles]), cleanText(row[cHectares]));

    const rawCert = cleanText(row[cBio]);
    const certUpper = rawCert.toUpperCase();
    const isOrganic = Boolean(
      certUpper &&
      !['NESSUNA CERTIFICAZIONE', 'SENZA CERTIFICAZIONE', 'NO', 'NO BIO', 'NAN'].includes(certUpper)
    );
    const certification = isOrganic ? rawCert : '';

    const rawServ = cleanText(row[cServices]).toLowerCase();
    const hosp = [];
    if (rawServ.includes('camere')) hosp.push('accommodation');
    if (rawServ.includes('ristorante')) hosp.push('restaurant');
    if (rawServ.includes('vigna')) hosp.push('vineyard');
    if (rawServ.includes('piscina')) hosp.push('pool');

    const { marketStatus, importerName } = parseImporter(
      cleanText(row[cImpStatus]),
      cleanText(row[cImpName])
    );

    const producerEmail = cEmail !== -1 ? cleanText(row[cEmail]).toLowerCase() : '';

    newProducers.push([
      '', // table
      name,
      city,
      province,
      'Piedmont',
      production,
      '', // bio
      isOrganic ? 'TRUE' : 'FALSE',
      certification,
      marketStatus,
      importerName,
      hosp.join(', '),
      '', // logoUrl
      formatWebsiteDisplay(row[cWeb]),
      toTitleCase(cleanText(row[cRefName])),
      '', // contactRole
      producerEmail
    ]);

    const parsedWines = [];
    wineCols.forEach((colIdx) => {
      const rawWine = cleanText(row[colIdx]);
      if (!rawWine) return;
      const cleaned = formatWineVba62Full(rawWine);
      parsedWines.push({ ...cleaned, score: calcWineOrderScore(cleaned.fullName) });
    });

    parsedWines.sort((a, b) => a.score - b.score);
    parsedWines.forEach((w, idx) => {
      newWines.push([
        name, w.fullName, w.vintage, w.color, w.style, w.denomination,
        isOrganic ? 'TRUE' : 'FALSE', idx + 1
      ]);
    });
  }

  appendRowsToSheet(prodSheet, newProducers);
  appendRowsToSheet(winesSheet, newWines);
  generateReportSheet();

  SpreadsheetApp.getUi().alert(
    newProducers.length === 0
      ? 'Nessuna nuova cantina trovata. Report aggiornato.'
      : `Aggiunte ${newProducers.length} nuove cantine e ${newWines.length} nuovi vini! Report aggiornato.`
  );
}

// ============================================================================
// 4. PARSER VINI VBA V6.2 + NUOVE REGOLE
// ============================================================================
function formatWineVba62Full(vinoRaw) {
  let w = cleanText(vinoRaw);
  if (!w) return { fullName: '', vintage: '', color: 'red', style: 'Still', denomination: '' };

  w = w
    .replace(/\(bio(?:\s*-\s*metodo classico)?\)/gi, '')
    .replace(/preferito per la masterclass/gi, '')
    .replace(/[`‘’]/g, "'")
    .replace(/[“”"]/g, '')
    .replace(/QUALITA'/gi, 'Qualità')
    .replace(/NEBOLE'/gi, 'Nebolé')
    .replace(/RABAJA'/gi, 'Rabajà')
    .replace(/RUCHE'/gi, 'Ruchè')
    .replace(/ROSE'/gi, 'Rosé')
    .replace(/SORI'/gi, 'Sorì')
    .replace(/BRAGHE'/gi, 'Braghé')
    .replace(/NOE'/gi, 'Noè')
    .replace(/PAS DOSE'/gi, 'Pas Dosé')
    .replace(/\bD[' ]ALBA\b/gi, "d'Alba")
    .replace(/\bD[' ]ASTI\b/gi, "d'Asti")
    .replace(/\bD[' ]ACQUI\b/gi, "d'Acqui")
    .replace(/\bCOME DI\b/gi, 'del Comune di')
    .replace(/\bDELL[' ]ANNUNZIATA\b/gi, "dell'Annunziata")
    .replace(/\bMOMFERRATO\b/gi, 'Monferrato')
    .replace(/\bDCOG\b|\bODCG\b/gi, 'DOCG')
    .replace(/\bDOCG DOCG\b/gi, 'DOCG')
    .replace(/\bDOC DOC\b/gi, 'DOC');

  let tokenAnno = '';
  const yearMatch = w.match(/\b(19\d{2}|20\d{2})\b/);
  if (yearMatch) {
    tokenAnno = yearMatch[1];
    w = cleanText(w.replace(yearMatch[0], ''));
  }
  w = cleanText(w.replace(/[,.]+$/, ''));

  const wLow = w.toLowerCase();

  // Regola specifica Castellinaldo Barbera -> Barbera d'Alba DOC Castellinaldo Superiore
  if (wLow.includes('castellinaldo') && wLow.includes('barbera')) {
    const full = `Barbera d'Alba DOC Castellinaldo${wLow.includes('superiore') ? ' Superiore' : ''}${tokenAnno ? ' ' + tokenAnno : ''}`;
    return buildWineMeta(full, tokenAnno, "Barbera d'Alba DOC");
  }

  // Regola Colli Tortonesi
  if (/colli tortonesi|derthona|monleale|bragh[eé]|montino|vegia rampana|bricco bartolomeo/.test(wLow)) {
    const prefix = 'Colli Tortonesi DOC';
    let full = `${prefix} Derthona Timorasso`;
    if (wLow.includes('piccolo')) full = `${prefix} Derthona Timorasso "Piccolo"`;
    else if (wLow.includes('montino')) full = `${prefix} Derthona Timorasso "Il Montino"`;
    else if (wLow.includes('bricco bartolomeo')) full = `${prefix} Cortese "Bricco Bartolomeo"`;
    else if (wLow.includes('vegia rampana')) full = `${prefix} Barbera "Vegia Rampana"`;
    else if (wLow.includes('bricco san michele')) full = `${prefix} Derthona Timorasso Bricco San Michele`;
    else if (wLow.includes('cavallina')) full = `${prefix} Derthona Timorasso Cavallina`;
    else if (/bragh[eé]/.test(wLow)) full = `${prefix} Freisa "Braghé"`;
    else if (wLow.includes('monleale')) full = `${prefix} Barbera Monleale`;

    return buildWineMeta(`${full}${tokenAnno ? ' ' + tokenAnno : ''}`, tokenAnno, prefix);
  }

  let tokenSuperiore = '';
  if (/\bsuperiore\b/i.test(w)) {
    tokenSuperiore = 'Superiore';
    w = w.replace(/\bsuperiore\b/gi, '');
  }
  let tokenRiserva = '';
  if (/\briserva\b/i.test(w)) {
    tokenRiserva = 'Riserva';
    w = w.replace(/\briserva\b/gi, '');
  }
  let tokenTecnico = '';
  const tecMatch = w.match(/\b(\d+)\s+mesi\s+(?:su|sui|in)\s+lieviti\b/i);
  if (tecMatch) {
    tokenTecnico = `${tecMatch[1]} Mesi sui Lieviti`;
    w = w.replace(tecMatch[0], '');
  }
  w = cleanText(w);

  let tokenDenom = '';
  let tokenDoc = '';

  if (/vino spumante di qualit[aà]|\bvsq\b/i.test(w)) {
    tokenDenom = 'Vino Spumante di Qualità';
    w = w.replace(/vino spumante di qualit[aà]|\bvsq\b/gi, '');
  } else if (/vino spumante/i.test(w)) {
    tokenDenom = 'Vino Spumante';
    w = w.replace(/vino spumante/gi, '');
  } else if (/\bpelaverga\b/i.test(w)) {
    tokenDenom = 'Verduno Pelaverga';
    tokenDoc = 'DOC';
    w = w.replace(/\bverduno\b|\bpelaverga\b|\bdoc\b/gi, '');
  } else {
    const knownDenoms = [
      ['Roero Arneis', 'Roero Arneis', 'DOCG'],
      ['Roero', 'Roero', 'DOCG'],
      ['Barolo', 'Barolo', 'DOCG'],
      ['Barbaresco', 'Barbaresco', 'DOCG'],
      ["Barbera d'Asti", "Barbera d'Asti", 'DOCG'],
      ['Nizza', 'Nizza', 'DOCG'],
      ['Gattinara', 'Gattinara', 'DOCG'],
      ['Ghemme', 'Ghemme', 'DOCG'],
      ['Alta Langa', 'Alta Langa', 'DOCG'],
      ['Gavi', 'Gavi', 'DOCG'],
      ["Moscato d'Asti", "Moscato d'Asti", 'DOCG'],
      ['Canelli', 'Canelli', 'DOCG'],
      ["Brachetto d'Acqui", "Brachetto d'Acqui", 'DOCG'],
      ["Dolcetto di Diano d'Alba", "Dolcetto di Diano d'Alba", 'DOCG'],
      ['Erbaluce di Caluso', 'Erbaluce di Caluso', 'DOCG'],
      ['Ruch[eè] di Castagnole Monferrato', 'Ruchè di Castagnole Monferrato', 'DOCG'],
      ['Ruch[eè]', 'Ruchè', 'DOCG'],
      ['Dogliani', 'Dogliani', 'DOCG'],
      ['Monferrato(?:\\s+DOC)?\\s+Bianco', 'Monferrato DOC Bianco', ''],
      ['Monferrato(?:\\s+DOC)?\\s+Rosso', 'Monferrato DOC Rosso', ''],
      ['Monferrato(?:\\s+DOC)?\\s+Dolcetto', 'Monferrato DOC Dolcetto', ''],
      ['Monferrato(?:\\s+DOC)?\\s+Nebbiolo', 'Monferrato DOC Nebbiolo', ''],
      ['Langhe(?:\\s+DOC)?\\s+Nebbiolo', 'Langhe DOC Nebbiolo', ''],
      ['Langhe(?:\\s+DOC)?\\s+Arneis', 'Langhe DOC Arneis', ''],
      ['Langhe(?:\\s+DOC)?\\s+Chardonnay', 'Langhe DOC Chardonnay', ''],
      ['Langhe(?:\\s+DOC)?\\s+Riesling', 'Langhe DOC Riesling', ''],
      ['Langhe(?:\\s+DOC)?\\s+Rosato', 'Langhe DOC Rosato', ''],
      ['Langhe(?:\\s+DOC)?\\s+Nascetta', 'Langhe DOC Nascetta', ''],
      ['Langhe(?:\\s+DOC)?\\s+Favorita', 'Langhe DOC Favorita', ''],
      ['Langhe(?:\\s+DOC)?\\s+Freisa', 'Langhe DOC Freisa', ''],
      ['Langhe(?:\\s+DOC)?\\s+Pinot Nero', 'Langhe DOC Pinot Nero', ''],
      ['Langhe(?:\\s+DOC)?\\s+Bianco', 'Langhe DOC Bianco', ''],
      ['Langhe DOC', 'Langhe DOC', ''],
      ['Piemonte(?:\\s+DOC)?\\s+Grignolino', 'Piemonte DOC Grignolino', ''],
      ['Piemonte(?:\\s+DOC)?\\s+Albarossa', 'Piemonte DOC Albarossa', ''],
      ['Piemonte(?:\\s+DOC)?\\s+Barbera', 'Piemonte DOC Barbera', ''],
      ['Piemonte(?:\\s+DOC)?\\s+Spumante', 'Piemonte DOC Spumante', ''],
      ['Langhe', 'Langhe', 'DOC'],
      ['Monferrato', 'Monferrato', 'DOC'],
      ["Nebbiolo d'Alba", "Nebbiolo d'Alba", 'DOC'],
      ["Barbera d'Alba", "Barbera d'Alba", 'DOC'],
      ["Dolcetto d'Alba", "Dolcetto d'Alba", 'DOC'],
      ["Grignolino d'Asti", "Grignolino d'Asti", 'DOC'],
      ["Freisa d'Asti", "Freisa d'Asti", 'DOC'],
      ['Coste della Sesia', 'Coste della Sesia', 'DOC'],
      ['Nebbiolo Spumante', 'Nebbiolo Spumante', 'DOC'],
      ['Piemonte', 'Piemonte', 'DOC']
    ];
    for (const [pattern, outDenom, outDoc] of knownDenoms) {
      const rx = new RegExp(`\\b${pattern}\\b`, 'i');
      if (rx.test(w)) {
        tokenDenom = outDenom;
        tokenDoc = outDoc;
        w = w.replace(rx, '');
        break;
      }
    }
  }
  w = cleanText(w);

  const fantasyList = [
    'Rosè de Noir Extra Brut Millesimato', 'Blanc de Noir Zèro Dosage',
    "La Vigna dell'Angelo", 'Vigne Sorì San Martino', 'Vigna Sori Ginestra', 'Vigna Sori',
    'Donna Margherita', 'Bricco Bartolomeo', 'Bricco del Drago', 'Bosco delle Cicale',
    'Vigna Pressenda', 'Cascina Sciulun', 'Vigna dei Prey', 'Millenovecento48',
    'Ciabot Mentin', 'Bricco Bastia', 'Bricco Torta', 'Tenuta Parco', 'Vegia Rampana',
    'Il Montino', 'La Barbatella', 'Undicicomuni', 'Sui Cristalli', 'Aeroplanservaj',
    'Perarmando', 'I Manichei', 'Settembrino', 'Pian Balbo', 'Costa Bruna', 'Classe 91',
    'El Sartu', 'Fontanassa', '2Reblanc', 'Capisme-e', 'Ginestrino', 'Braghé', 'Piccolo',
    'Vignota', 'Special', 'Chèrna', 'Cherna', 'Nebolé', 'Nebole', 'Arvià', 'Arvia',
    'Sbilauta', 'Mesedì', 'Pajana', 'Percristina', 'Persiera', 'Zinzasco', 'Buschet',
    'Silio', 'Odda', 'Delia', 'Siamne', 'Ruanera', 'Noè', 'Lin', 'Trey', 'Ranera',
    'La Villa', 'La Chiesa', 'I Cortini', 'Bilotto'
  ];

  let fantasyFound = '';
  for (const fName of fantasyList) {
    const rx = new RegExp(`\\b${escapeRegex(fName)}(?=[^a-zA-Z0-9À-ÿ]|$)`, 'i');
    if (rx.test(w)) {
      const cleanF = fName.toLowerCase() === 'nebole' ? 'Nebolé' : fName;
      fantasyFound = `"${cleanF}"`;
      w = cleanText(w.replace(rx, ''));
      break;
    }
  }

  const mgaList = [
    'Albesani Vigna Santo Stefano', 'Rocche di Castiglione', "Rocche dell'Annunziata",
    'Giacosa Spessa', 'Bricco San Michele', 'Bricco San Pietro', 'Monvigliero',
    'Castelletto', 'Montebertotto', 'Serragrilli', 'Bric Balin', 'Montestefano',
    'Montanello', 'Mariondino', 'Bricco Ambrogio', 'Bricco Luciani', 'Vallegrande',
    'San Stunet', 'Cavallina', 'Monleale', 'Derthona', 'Cerretta', 'Giacosa',
    'Roncaglie', 'Badarina', 'Fausoni', 'Marcorino', 'Bordini', 'Gallina',
    'Bussia', 'Ravera', 'Villero', 'Cannubi', 'Ginestra', 'Conca', 'Perno', 'Boiolo',
    'Giachini', 'Case Nere', 'Serra', 'Ascheri', 'Pianezzo'
  ];

  let mgaFound = '';
  for (const mName of mgaList) {
    const rx = new RegExp(`\\b${escapeRegex(mName)}\\b`, 'i');
    if (rx.test(w)) {
      mgaFound = mName;
      w = cleanText(w.replace(rx, ''));
      break;
    }
  }

  let tokenComune = '';
  const comMap = [
    [/\b(?:del\s+)?comune\s+di\s+monforte(?:\s*d'alba)?\b|\bmonforte(?:\s*d'alba)?\b/i, "del Comune di Monforte d'Alba"],
    [/\b(?:del\s+)?comune\s+di\s+la\s*morra\b|\bla\s*morra\b/i, 'del Comune di La Morra'],
    [/\b(?:del\s+)?comune\s+di\s+verduno\b|\bverduno\b/i, 'del Comune di Verduno'],
    [/\b(?:del\s+)?comune\s+di\s+castiglione(?:\s*falletto)?\b/i, 'del Comune di Castiglione Falletto'],
    [/\b(?:del\s+)?comune\s+di\s+serralunga(?:\s*d'alba)?\b|\bserralunga(?:\s*d'alba)?\b/i, "del Comune di Serralunga d'Alba"],
    [/\b(?:del\s+)?comune\s+di\s+novello\b/i, 'del Comune di Novello']
  ];
  for (const [rx, label] of comMap) {
    if (rx.test(w)) {
      tokenComune = label;
      w = cleanText(w.replace(rx, ''));
      break;
    }
  }

  if (!tokenDoc && !/\bDOCG?\b/.test(tokenDenom) && !tokenDenom.startsWith('Vino Spumante')) {
    if (/\bdocg\b/i.test(w)) {
      tokenDoc = 'DOCG';
      w = w.replace(/\bdocg\b/gi, '');
    } else if (/\bdoc\b/i.test(w)) {
      tokenDoc = 'DOC';
      w = w.replace(/\bdoc\b/gi, '');
    }
  } else {
    w = w.replace(/\bdocg?\b/gi, '');
  }
  w = cleanText(w);

  const cleanRes = w.replace(/["']/g, ' ').trim();
  const isJunkOnly = /^(del|comune|di|del comune|del comune di|comune di|doc|docg|barolo|barbaresco|pelaverga|verduno|\s)+$/i.test(cleanRes);
  if (cleanRes && !isJunkOnly && !fantasyFound) {
    fantasyFound = `"${toTitleCase(cleanRes)}"`;
  }

  const parts = [
    tokenDenom, tokenDoc, tokenSuperiore, tokenComune,
    mgaFound, tokenRiserva, fantasyFound, tokenTecnico, tokenAnno
  ].filter(Boolean);

  const fullName = cleanText(parts.join(' '))
    .replace(/dell'annunziata/gi, "dell'Annunziata")
    .replace(/d'alba/gi, "d'Alba")
    .replace(/d'asti/gi, "d'Asti")
    .replace(/d'acqui/gi, "d'Acqui");

  const uniformDenom = tokenDenom
    ? (tokenDoc && !/\bDOCG?\b/.test(tokenDenom) ? `${tokenDenom} ${tokenDoc}` : tokenDenom)
    : '';

  return buildWineMeta(fullName, tokenAnno, uniformDenom);
}

function buildWineMeta(fullName, vintage, denomination) {
  const score = calcWineOrderScore(fullName);
  const low = fullName.toLowerCase();
  let color = 'red';
  let style = 'Still';

  if (score === 1) {
    color = 'sparkling';
    style = 'Sparkling';
  } else if (low.includes('rosato') || low.includes('rosé') || low.includes('rosè')) {
    color = 'rose';
  } else if (score === 2 || score === 8) {
    color = 'white';
  }

  return { fullName, vintage, color, style, denomination };
}

function calcWineOrderScore(wineName) {
  const v = cleanText(wineName).toLowerCase();
  if (/alta langa|spumante|brut|pas dos[eé]|metodo classico|blanc de noir|ros[eèé] de noir|nebol[eé]/.test(v)) return 1;
  if (/moscato|canelli|brachetto|vermouth|passito|loazzolo|malvasia|strevi/.test(v)) return 8;
  if (v.includes('riserva') && /barolo|barbaresco|gattinara|nizza/.test(v)) return 7;
  if (/arneis|gavi|cortese|erbaluce|derthona|timorasso|chardonnay|riesling|nascetta|favorita|bianco/.test(v)) return 2;
  if (v.includes('barbaresco')) return 5;
  if (v.includes('barolo')) return 6;
  if (/terre alfieri|barbera d['’]asti|nizza|boca|bramaterra|gattinara|ghemme|roero docg|dogliani/.test(v)) return 4;
  if (/nebbiolo|pelaverga|pinot|dolcetto|barbera d['’]alba|grignolino|ruch[eè]|freisa|coste della sesia|rosato|ros[eé]|albarossa/.test(v)) return 3;
  return 9;
}

// ============================================================================
// 5. UTILITY & FORMATTAZIONE NOMI
// ============================================================================
function cleanWineryName(raw) {
  let s = cleanText(raw)
    .replace(/(?:azienda\s+agricola|az\.?\s*agr\.?|societ[aà]\s+agricola\s+semplice|societ[aà]\s+agricola|soc\.?\s*agr\.?|s\.s\.a\.?|s\.r\.l\.?|s\.a\.c\.?|s\.s\.|viticoltore)/gi, '')
    .replace(/\s+\./g, ' ')
    .replace(/^[\s.,-]+|[\s.,-]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!s) s = cleanText(raw);
  return toTitleCase(s);
}

function formatCityName(raw) {
  if (!raw) return '';
  const cleaned = raw.replace(/\s*,\s*/g, ', ').replace(/,\s*$/, '').trim();
  return toTitleCase(cleaned)
    .replace(/D'alba/gi, "d'Alba")
    .replace(/D'asti/gi, "d'Asti")
    .replace(/D'elvio/gi, "d'Elvio");
}

function formatProduction(bottlesRaw, hectaresRaw) {
  const parts = [];
  if (bottlesRaw) {
    const formatted = bottlesRaw
      .replace(/[']/g, '.')
      .replace(/\b(\d{4,})\b/g, (m) => m.replace(/\B(?=(\d{3})+(?!\d))/g, '.'));
    parts.push(`Production: ${formatted} bottles`);
  }
  if (hectaresRaw) parts.push(`${hectaresRaw} ha`);
  return parts.join(' • ');
}

function formatWebsiteDisplay(url) {
  let s = cleanText(url).toLowerCase();
  if (!s || s === 'nan') return '';
  s = s.replace(/^https?:\/\//, '').split('/')[0];
  if (s && !s.startsWith('www.')) s = `www.${s}`;
  return s;
}

function ensureHttps(url) {
  const s = cleanText(url).toLowerCase();
  if (!s || s === 'nan') return '';
  return s.startsWith('http://') || s.startsWith('https://') ? s : `https://${s}`;
}

function resolveLogoUrl(rawLogo, logoBaseUrl) {
  const val = cleanText(rawLogo);
  if (!val) return '';
  if (/^(https?:\/\/|assets\/)/i.test(val)) return val;
  return `${logoBaseUrl}${val}`;
}

function parseImporter(statusRaw, nameRaw) {
  const s = statusRaw.toLowerCase();
  const n = nameRaw.toLowerCase();
  if (n.includes('non specificare') || s.includes('non specificare')) {
    return { marketStatus: '', importerName: '' };
  }
  const junk = ['', 'no', 'nan', '/', '-', '0', 'nessun importatore', 'non importata', 'azienda alla ricerca di importatore'];
  const cleanImp = junk.includes(n) || /^\.+$/.test(n) ? '' : nameRaw;
  if (s.includes('importata') && cleanImp) return { marketStatus: 'Imported', importerName: cleanImp };
  if (s.includes('ricerca')) return { marketStatus: 'Seeking', importerName: '' };
  if (cleanImp) return { marketStatus: 'Imported', importerName: cleanImp };
  return { marketStatus: 'Seeking', importerName: '' };
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractSpreadsheetId(urlOrId) {
  const s = cleanText(urlOrId);
  const match = s.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (match) return match[1];
  return /^[a-zA-Z0-9-_]{20,}$/.test(s) ? s : '';
}

function cleanText(val) {
  return val === null || val === undefined ? '' : String(val).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

function toTitleCase(str) {
  return str ? str.toLowerCase().replace(/(?:^|\s|['-])\S/g, (c) => c.toUpperCase()) : '';
}

function slugify(str) {
  return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function toBool(val) {
  if (typeof val === 'boolean') return val;
  const s = String(val || '').trim().toLowerCase();
  return s === 'true' || s === 'si' || s === 'sì' || s === '1' || s === 'yes';
}

function readKeyValueSheet(sheet) {
  const map = {};
  if (!sheet) return map;
  const tz = Session.getScriptTimeZone();
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    const k = cleanText(rows[i][0]);
    if (!k) continue;
    const rawVal = rows[i][1];
    map[k] = rawVal instanceof Date
      ? Utilities.formatDate(rawVal, tz, 'yyyy-MM-dd')
      : cleanText(rawVal);
  }
  return map;
}

function readTableSheet(sheet) {
  if (!sheet) return [];
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const headers = data[0].map((h) => cleanText(h));
  const out = [];
  for (let i = 1; i < data.length; i++) {
    const obj = {};
    let hasValue = false;
    headers.forEach((h, idx) => {
      if (!h) return;
      obj[h] = data[i][idx];
      if (data[i][idx] !== '' && data[i][idx] !== null) hasValue = true;
    });
    if (hasValue) out.push(obj);
  }
  return out;
}

function appendRowsToSheet(sheet, rows) {
  if (!sheet || rows.length === 0) return;
  const startRow = Math.max(sheet.getLastRow() + 1, 2);
  sheet.getRange(startRow, 1, rows.length, rows[0].length).setValues(rows);
}


function syncMasterclassWineMetadata() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const mcSheet = ss.getSheetByName('Masterclasses');
  if (!mcSheet || mcSheet.getLastRow() < 2) {
    SpreadsheetApp.getUi().alert('Nessuna riga trovata nel foglio Masterclasses.');
    return;
  }

  const colMap = getSheetHeaderMap_(mcSheet);
  if (!colMap.winename) {
    SpreadsheetApp.getUi().alert('Colonna wineName non trovata nella riga 1 di Masterclasses.');
    return;
  }

  const { winesLookup, producersOrganic } = buildMasterclassLookups_(ss);
  const lastRow = mcSheet.getLastRow();
  let updatedCount = 0;

  for (let r = 2; r <= lastRow; r++) {
    if (autofillMasterclassRow_(mcSheet, r, colMap, winesLookup, producersOrganic, false)) {
      updatedCount++;
    }
  }

  SpreadsheetApp.getUi().alert(`Sync Masterclass completato! Righe aggiornate: ${updatedCount}.`);
}

function buildMasterclassLookups_(ss) {
  const winesRows = readTableSheet(ss.getSheetByName('Wines'));
  const prodRows = readTableSheet(ss.getSheetByName('Producers'));

  const winesLookup = {};
  winesRows.forEach((w) => {
    const pSlug = slugify(w.producerName);
    const wSlug = slugify(w.name);
    if (!pSlug || !wSlug) return;
    winesLookup[`${pSlug}::${wSlug}`] = {
      vintage: cleanText(w.vintage),
      color: cleanText(w.color).toLowerCase() || 'red',
      style: cleanText(w.style) || 'Still',
      denomination: cleanText(w.denomination),
      organic: toBool(w.organic) ? 'TRUE' : 'FALSE'
    };
  });

  const producersOrganic = {};
  prodRows.forEach((p) => {
    const pSlug = slugify(p.name);
    if (pSlug) producersOrganic[pSlug] = toBool(p.organic) ? 'TRUE' : 'FALSE';
  });

  return { winesLookup, producersOrganic };
}

function autofillMasterclassRow_(sheet, rowIdx, colMap, winesLookup, producersOrganic, overwriteExisting) {
  const lastCol = sheet.getLastColumn();
  if (lastCol < 1) return false;

  const rowVals = sheet.getRange(rowIdx, 1, 1, lastCol).getValues()[0];
  const getVal = (key) => (colMap[key] ? cleanText(rowVals[colMap[key] - 1]) : '');

  const wineryName = getVal('wineryname');
  const wineName = getVal('winename');
  if (!wineName) return false;

  const pSlug = slugify(wineryName);
  const wSlug = slugify(wineName);
  const matched = winesLookup[`${pSlug}::${wSlug}`];
  const parsed = matched ? null : formatWineVba62Full(wineName);

  const targets = {
    vintage: matched ? matched.vintage : parsed.vintage,
    color: matched ? matched.color : parsed.color,
    style: matched ? matched.style : parsed.style,
    denomination: matched ? matched.denomination : parsed.denomination,
    organic: matched ? matched.organic : (producersOrganic[pSlug] || 'FALSE')
  };

  let changed = false;
  Object.keys(targets).forEach((key) => {
    const colIdx = colMap[key];
    if (!colIdx) return;
    const curVal = getVal(key);
    const nextVal = overwriteExisting || !curVal ? targets[key] : curVal;
    if (nextVal !== curVal) {
      sheet.getRange(rowIdx, colIdx).setValue(nextVal);
      changed = true;
    }
  });

  return changed;
}

function getSheetHeaderMap_(sheet) {
  const lastCol = sheet.getLastColumn();
  if (lastCol < 1) return {};
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const map = {};
  headers.forEach((h, idx) => {
    const key = cleanText(h).toLowerCase().replace(/\s+/g, '');
    if (key) map[key] = idx + 1;
  });
  return map;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonPostResponse_({ ok: false, error: 'EMPTY_PAYLOAD' });
    }

    const body = JSON.parse(e.postData.contents);
    const eventId = cleanText(body && body.eventId);
    const events = body && Array.isArray(body.events) ? body.events : null;

    if (!eventId || !events || events.length === 0 || events.length > 100) {
      return jsonPostResponse_({ ok: false, error: 'INVALID_PAYLOAD' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const eventMap = readKeyValueSheet(ss.getSheetByName('Event_Info'));
    const activeEventId = buildCleanEventId_(eventMap);

    if (!activeEventId || eventId !== activeEventId) {
      return jsonPostResponse_({ ok: false, error: 'INVALID_EVENT_ID' });
    }

    lock.waitLock(10000);

    let logSheet = ss.getSheetByName('Analytics_Log');
    if (!logSheet) {
      logSheet = ss.insertSheet('Analytics_Log');
      logSheet.setTabColor('#37474F');
      const headers = ['timestamp', 'dateTimeLocal', 'eventId', 'deviceId', 'sessionId', 'action', 'delta', 'targetId', 'extra', 'userRole'];
      const headerRange = logSheet.getRange(1, 1, 1, headers.length);
      headerRange.setValues([headers]);
      headerRange
        .setBackground('#37474F')
        .setFontColor('#FFFFFF')
        .setFontWeight('bold')
        .setHorizontalAlignment('left');
      logSheet.setRowHeight(1, 32);
      logSheet.setFrozenRows(1);
      headerRange.createFilter();
    } else {
      const colMap = getSheetHeaderMap_(logSheet);
      if (!colMap.userrole) {
        logSheet.getRange(1, 10)
          .setValue('userRole')
          .setBackground('#37474F')
          .setFontColor('#FFFFFF')
          .setFontWeight('bold')
          .setHorizontalAlignment('left');
      }
    }

    const now = new Date();
    const localDateStr = Utilities.formatDate(now, 'Europe/Rome', 'dd/MM/yyyy HH:mm:ss');
    const rows = [];

    events.forEach((ev) => {
      if (!ev || typeof ev !== 'object') return;
      const action = sanitizeAnalyticsCell_(ev.action);
      if (!action) return;
      const rawDelta = Number(ev.delta);
      const delta = rawDelta === -1 ? -1 : (rawDelta === 0 ? 0 : 1);
      const rawRole = cleanText(ev.userRole).toLowerCase();
      const userRole = (rawRole === 'trade' || rawRole === 'consumer') ? rawRole : sanitizeAnalyticsCell_(ev.userRole);

      rows.push([
        sanitizeAnalyticsCell_(ev.timestamp || now.toISOString()),
        localDateStr,
        sanitizeAnalyticsCell_(eventId),
        sanitizeAnalyticsCell_(ev.deviceId),
        sanitizeAnalyticsCell_(ev.sessionId),
        action,
        delta,
        sanitizeAnalyticsCell_(ev.targetId),
        sanitizeAnalyticsCell_(ev.extra),
        userRole
      ]);
    });

    if (rows.length > 0) {
      const startRow = Math.max(logSheet.getLastRow() + 1, 2);
      logSheet.getRange(startRow, 1, rows.length, 10).setValues(rows);
    }

    return jsonPostResponse_({ ok: true, count: rows.length });
  } catch (err) {
    return jsonPostResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function sanitizeAnalyticsCell_(val) {
  let s = cleanText(val).slice(0, 120);
  if (/^[=+\-@]/.test(s)) {
    s = `'${s}`;
  }
  return s;
}

function jsonPostResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function analyticsSlugify_(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(societa\s+agricola(?:\s+semplice)?|azienda\s+agricola|soc\.?\s*agr\.?|az\.?\s*agr\.?|s\.s\.a\.?|s\.r\.l\.?|s\.a\.c\.?|s\.s\.|srl|ssa|ss|sac)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function syncSlugsForAnalytics() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const prodSheet = ss.getSheetByName('Producers');
  const winesSheet = ss.getSheetByName('Wines');
  const mcSheet = ss.getSheetByName('Masterclasses');

  let updatedProducers = 0;
  let updatedWines = 0;
  let updatedMc = 0;

  if (prodSheet) {
    updatedProducers = upsertSlugColumn_(prodSheet, 'slug', (row, colMap) => {
      const name = colMap.name ? cleanText(row[colMap.name - 1]) : '';
      return name ? analyticsSlugify_(name) : '';
    });
  }

  if (winesSheet) {
    updatedWines = upsertSlugColumn_(winesSheet, 'slug', (row, colMap) => {
      const prod = colMap.producername ? cleanText(row[colMap.producername - 1]) : '';
      const wine = colMap.name ? cleanText(row[colMap.name - 1]) : '';
      return prod && wine ? analyticsSlugify_(`${prod}_${wine}`) : '';
    });
  }

  if (mcSheet) {
    updatedMc = upsertSlugColumn_(mcSheet, 'slug', (row, colMap) => {
      const prod = colMap.wineryname ? cleanText(row[colMap.wineryname - 1]) : '';
      const wine = colMap.winename ? cleanText(row[colMap.winename - 1]) : '';
      return wine ? analyticsSlugify_(`${prod}_${wine}`) : '';
    });
  }

  SpreadsheetApp.getUi().alert(
    `Slug aggiornati!\n- Producers: ${updatedProducers}\n- Wines: ${updatedWines}\n- Masterclasses: ${updatedMc}`
  );
}

function upsertSlugColumn_(sheet, colName, builderFn) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;

  const colMap = getSheetHeaderMap_(sheet);
  let slugCol = colMap[colName.toLowerCase()];
  if (!slugCol) {
    slugCol = sheet.getLastColumn() + 1;
    sheet.getRange(1, slugCol).setValue(colName);
  }

  const lastCol = Math.max(sheet.getLastColumn(), slugCol);
  const values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  const slugOut = values.map((row) => [builderFn(row, colMap)]);
  sheet.getRange(2, slugCol, slugOut.length, 1).setValues(slugOut);

  const existingFilter = sheet.getFilter();
  if (existingFilter) {
    existingFilter.remove();
    sheet.getRange(1, 1, lastRow, lastCol).createFilter();
  }

  return slugOut.filter((r) => r[0] !== '').length;
}

function buildCleanEventId_(eventMap) {
  const explicitId = cleanText(eventMap && eventMap.eventId);
  if (explicitId) {
    return slugify(explicitId);
  }
  const citySlug = slugify(eventMap && eventMap.city ? eventMap.city : 'event') || 'event';
  const dateSource = `${cleanText(eventMap && eventMap.date)} ${cleanText(eventMap && eventMap.dateLabel)}`;
  const yearMatch = dateSource.match(/\b(20\d{2})\b/);
  const year = yearMatch ? yearMatch[1] : '2027';
  return `bf-${citySlug}-${year}`;
}

function buildAnalyticsDashboard() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const logSheet = ss.getSheetByName('Analytics_Log');
  if (!logSheet || logSheet.getLastRow() < 2) {
    SpreadsheetApp.getUi().alert('Nessun dato presente in Analytics_Log.');
    return;
  }

  const logs = readTableSheet(logSheet);
  const producers = readTableSheet(ss.getSheetByName('Producers'));
  const wines = readTableSheet(ss.getSheetByName('Wines'));
  const masterclasses = readTableSheet(ss.getSheetByName('Masterclasses'));

  const prodBySlug = {};
  producers.forEach((p) => {
    const s = analyticsSlugify_(p.name);
    if (s) prodBySlug[s] = { name: cleanText(p.name), table: cleanText(p.table) || '-' };
  });

  const wineBySlug = {};
  wines.forEach((w) => {
    const s = analyticsSlugify_(`${w.producerName}_${w.name}`);
    if (s) {
      wineBySlug[s] = {
        wineName: cleanText(w.name),
        producerName: cleanText(w.producerName),
        denomination: cleanText(w.denomination) || '-',
        vintage: cleanText(w.vintage) || '-'
      };
    }
  });

  masterclasses.forEach((m) => {
    const s = analyticsSlugify_(`${m.wineryName}_${m.wineName}`);
    if (s && !wineBySlug[s]) {
      wineBySlug[s] = {
        wineName: cleanText(m.wineName),
        producerName: cleanText(m.wineryName) || cleanText(m.title),
        denomination: cleanText(m.denomination) || '-',
        vintage: cleanText(m.vintage) || '-'
      };
    }
  });

  const devices = new Set();
  const sessions = new Set();
  let pwaOpens = 0;
  let browserOpens = 0;
  let floorplanOpens = 0;
  let pdfOpens = 0;

  const prodOpens = {};
  const wineStats = {};
  const roleStats = {
    trade: { devices: new Set(), sessions: new Set(), appOpens: 0, wineActions: 0 },
    consumer: { devices: new Set(), sessions: new Set(), appOpens: 0, wineActions: 0 },
    unknown: { devices: new Set(), sessions: new Set(), appOpens: 0, wineActions: 0 }
  };

  logs.forEach((row) => {
    const dev = cleanText(row.deviceId);
    const ses = cleanText(row.sessionId);
    const action = cleanText(row.action);
    const delta = Number(row.delta) || 0;
    const target = cleanText(row.targetId);
    const extra = cleanText(row.extra);
    const rawRole = cleanText(row.userRole).toLowerCase();
    const roleKey = (rawRole === 'trade' || rawRole === 'consumer') ? rawRole : 'unknown';

    if (dev) {
      devices.add(dev);
      roleStats[roleKey].devices.add(dev);
    }
    if (ses) {
      sessions.add(ses);
      roleStats[roleKey].sessions.add(ses);
    }

    if (action === 'app_open') {
      if (extra === 'pwa') pwaOpens += delta;
      else browserOpens += delta;
      roleStats[roleKey].appOpens += delta;
    } else if (action === 'floorplan_open') {
      floorplanOpens += delta;
    } else if (action === 'pdf_open') {
      pdfOpens += delta;
    }

    if (action === 'producer_open' && target) {
      prodOpens[target] = (prodOpens[target] || 0) + delta;
    }

    if (['wine_tasted', 'wine_totaste', 'wine_favourite', 'wine_note', 'pdf_open'].includes(action) && target && target !== 'territory_map') {
      if (!wineStats[target]) {
        wineStats[target] = { tasted: 0, toTaste: 0, favourite: 0, note: 0, pdf: 0, score: 0 };
      }
      if (action === 'wine_tasted') wineStats[target].tasted += delta;
      if (action === 'wine_totaste') wineStats[target].toTaste += delta;
      if (action === 'wine_favourite') wineStats[target].favourite += delta;
      if (action === 'wine_note') wineStats[target].note += delta;
      if (action === 'pdf_open') wineStats[target].pdf += delta;
      wineStats[target].score += delta;
      roleStats[roleKey].wineActions += delta;
    }
  });

  let dash = ss.getSheetByName('Analytics_Dashboard');
  if (!dash) {
    dash = ss.insertSheet('Analytics_Dashboard');
    dash.setTabColor('#7A1528');
  }
  dash.clear();

  const writeSection = (startRow, title, headers, rows) => {
    dash.getRange(startRow, 1).setValue(title).setFontWeight('bold').setFontSize(12).setFontColor('#7A1528');
    const headerRange = dash.getRange(startRow + 1, 1, 1, headers.length);
    headerRange.setValues([headers]).setBackground('#7A1528').setFontColor('#FFFFFF').setFontWeight('bold');
    if (rows.length > 0) {
      dash.getRange(startRow + 2, 1, rows.length, headers.length).setValues(rows);
    }
    return startRow + 2 + Math.max(rows.length, 1) + 2;
  };

  let curRow = 1;
  curRow = writeSection(curRow, '1. KPI GENERALI EVENTO', ['Metrica', 'Valore'], [
    ['Visitatori Unici (deviceId distinti)', devices.size],
    ['Sessioni Totali (sessionId distinti)', sessions.size],
    ['Aperture da PWA Installata', pwaOpens],
    ['Aperture da Browser', browserOpens],
    ['Aperture Floorplan', floorplanOpens],
    ['Aperture PDF (Technical Sheet & Territory Map)', pdfOpens]
  ]);

  const topProdRows = Object.entries(prodOpens)
    .map(([slug, count]) => {
      const info = prodBySlug[slug] || { name: slug, table: '-' };
      return [info.name, info.table, count];
    })
    .sort((a, b) => b[2] - a[2])
    .slice(0, 30);
  curRow = writeSection(curRow, '2. TOP PRODUTTORI (Aperture Scheda)', ['Cantina', 'Tavolo', 'Aperture'], topProdRows);

  const topWineRows = Object.entries(wineStats)
    .map(([slug, st]) => {
      const info = wineBySlug[slug] || { wineName: slug, producerName: '-', denomination: '-', vintage: '-' };
      return [info.wineName, info.producerName, info.denomination, info.vintage, st.tasted, st.toTaste, st.favourite, st.note, st.pdf, st.score];
    })
    .sort((a, b) => b[9] - a[9])
    .slice(0, 40);
  curRow = writeSection(
    curRow,
    '3. TOP VINI (Walk-Around & Masterclass)',
    ['Vino', 'Produttore', 'Denominazione', 'Annata', 'Tasted', 'To Taste', 'Favourite', 'Notes', 'PDF', 'Punteggio Totale'],
    topWineRows
  );

  const trendMap = {};
  Object.entries(wineStats).forEach(([slug, st]) => {
    const info = wineBySlug[slug] || { denomination: 'Altro', vintage: '-' };
    const key = `${info.denomination}::${info.vintage}`;
    if (!trendMap[key]) {
      trendMap[key] = { denom: info.denomination, vintage: info.vintage, tasted: 0, fav: 0, score: 0 };
    }
    trendMap[key].tasted += st.tasted;
    trendMap[key].fav += st.favourite;
    trendMap[key].score += st.score;
  });
  const trendRows = Object.values(trendMap)
    .map((t) => [t.denom, t.vintage, t.tasted, t.fav, t.score])
    .sort((a, b) => b[4] - a[4]);
  writeSection(curRow, '4. TREND PER DENOMINAZIONE E ANNATA', ['Denominazione', 'Annata', 'Tasted', 'Favourite', 'Interazioni Totali'], trendRows);

  const roleRows = [
    ['Trade', roleStats.trade.devices.size, roleStats.trade.sessions.size, roleStats.trade.appOpens, roleStats.trade.wineActions],
    ['Consumer', roleStats.consumer.devices.size, roleStats.consumer.sessions.size, roleStats.consumer.appOpens, roleStats.consumer.wineActions],
    ['Non specificato (storico)', roleStats.unknown.devices.size, roleStats.unknown.sessions.size, roleStats.unknown.appOpens, roleStats.unknown.wineActions]
  ];
  writeSection(curRow, '5. RIPARTIZIONE PER RUOLO (Trade vs Consumer)', ['Ruolo', 'Visitatori Unici', 'Sessioni', 'Aperture App', 'Interazioni Vini'], roleRows);

  dash.autoResizeColumns(1, 10);
  ss.setActiveSheet(dash);
  SpreadsheetApp.getUi().alert('Analytics_Dashboard aggiornata!');
}

function syncFromDatabase() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const eventMap = readKeyValueSheet(ss.getSheetByName('Event_Info'));
  const dbUrlOrId = cleanText(eventMap.databaseSheetUrl);

  if (!dbUrlOrId) {
    SpreadsheetApp.getUi().alert('Aggiungi la chiave databaseSheetUrl in Event_Info con il link del Google Sheet DATABASE - Barolo & Friends App.');
    return;
  }

  const dbId = extractSpreadsheetId(dbUrlOrId);
  if (!dbId) {
    SpreadsheetApp.getUi().alert('Link o ID non valido in Event_Info (databaseSheetUrl).');
    return;
  }

  const dbSs = SpreadsheetApp.openById(dbId);
  const dbSheet = dbSs.getSheets()[0];
  const dbRows = readTableSheet(dbSheet);
  if (dbRows.length === 0) {
    SpreadsheetApp.getUi().alert('Nessun dato trovato nel foglio sorgente DATABASE.');
    return;
  }

  const getFieldCI = (obj, key) => {
    const found = Object.entries(obj).find(
      ([k]) => cleanText(k).toLowerCase().replace(/\s+/g, '') === key
    );
    return found ? cleanText(found[1]) : '';
  };

  const bySlug = {};
  const byEmail = {};
  const byWebsite = {};

  dbRows.forEach((row) => {
    const dbName = getFieldCI(row, 'name');
    const dbAliases = getFieldCI(row, 'aliases');
    const dbEmail = getFieldCI(row, 'contactemail').toLowerCase();
    const dbWeb = formatWebsiteDisplay(getFieldCI(row, 'website'));
    const dbLogo = getFieldCI(row, 'logourl');
    const dbBio = getFieldCI(row, 'bio');

    if (!dbLogo && !dbBio) return;
    const entry = { logoUrl: dbLogo, bio: dbBio };

    if (dbName) {
      const s1 = slugify(dbName);
      const s2 = slugify(cleanWineryName(dbName));
      if (s1 && !bySlug[s1]) bySlug[s1] = entry;
      if (s2 && !bySlug[s2]) bySlug[s2] = entry;
    }

    if (dbAliases) {
      dbAliases.split(/[,;|]+/).forEach((alias) => {
        const aSlug = slugify(cleanText(alias));
        if (aSlug && !bySlug[aSlug]) bySlug[aSlug] = entry;
      });
    }

    if (dbEmail && !byEmail[dbEmail]) byEmail[dbEmail] = entry;
    if (dbWeb && !byWebsite[dbWeb]) byWebsite[dbWeb] = entry;
  });

  const prodSheet = ss.getSheetByName('Producers');
  if (!prodSheet || prodSheet.getLastRow() < 2) {
    SpreadsheetApp.getUi().alert('Nessun produttore trovato nel foglio Producers.');
    return;
  }

  const colMap = getSheetHeaderMap_(prodSheet);
  if (!colMap.name || !colMap.bio || !colMap.logourl) {
    SpreadsheetApp.getUi().alert('Colonne name, bio o logoUrl non trovate nella riga 1 di Producers.');
    return;
  }

  const lastRow = prodSheet.getLastRow();
  const lastCol = prodSheet.getLastColumn();
  const values = prodSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  let updatedBio = 0;
  let updatedLogo = 0;

  for (let i = 0; i < values.length; i++) {
    const rowVals = values[i];
    const pName = cleanText(rowVals[colMap.name - 1]);
    if (!pName) continue;

    const curBio = cleanText(rowVals[colMap.bio - 1]);
    const curLogo = cleanText(rowVals[colMap.logourl - 1]);
    if (curBio && curLogo) continue;

    let match = bySlug[slugify(pName)] || bySlug[slugify(cleanWineryName(pName))];
    if (!match && colMap.contactemail) {
      const pEmail = cleanText(rowVals[colMap.contactemail - 1]).toLowerCase();
      if (pEmail) match = byEmail[pEmail];
    }
    if (!match && colMap.website) {
      const pWeb = formatWebsiteDisplay(rowVals[colMap.website - 1]);
      if (pWeb) match = byWebsite[pWeb];
    }

    if (!match) continue;

    const sheetRow = i + 2;
    if (!curBio && match.bio) {
      prodSheet.getRange(sheetRow, colMap.bio).setValue(match.bio);
      updatedBio++;
    }
    if (!curLogo && match.logoUrl) {
      prodSheet.getRange(sheetRow, colMap.logourl).setValue(match.logoUrl);
      updatedLogo++;
    }
  }

  generateReportSheet();
  SpreadsheetApp.getUi().alert(
    `Sync Database completato!\n\n- Bio compilate: ${updatedBio}\n- Loghi compilati: ${updatedLogo}`
  );
}