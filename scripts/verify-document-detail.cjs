// Read-only integration check for the purchase-document detail API path.
// It uses the same capability configuration as the deployed server while
// bypassing the HTTP login guard so the data mapping can be verified locally.
const dotenv = require('dotenv');

dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ path: '.env', quiet: true });
if (process.env.SUDA_WEBUSER) {
  try {
    JSON.parse(process.env.SUDA_WEBUSER);
  } catch {
    process.env.SUDA_WEBUSER = process.env.SUDA_WEBUSER.replace(/\\"/g, '"');
  }
}
Object.assign(process.env, {
  NODE_ENV: 'development',
  MIAODA_LOCAL_DEV: '1',
  MIAODA_APP_TYPE: '3',
});

const assert = require('node:assert/strict');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/server/app.module');
const {
  ProcurementService,
} = require('../dist/server/modules/procurement/procurement.service');

const documents = {
  multiLine: 'reczz28c9g3x0y8c',
  singleLine: 'reczz28buy9R7WK2',
  pendingOrder: 'reczz28bsaYqqFQX',
};

function amounts(document) {
  return document.lines.map((line) => line.amount).sort((a, b) => a - b);
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });
  try {
    const service = app.get(ProcurementService);
    const list = await service.listDocuments('', 60);
    assert.ok(list.some((item) => item.recordId === documents.multiLine));

    const multiLine = await service.getDocument(documents.multiLine);
    assert.equal(multiLine.documentNumber, '001234');
    assert.equal(multiLine.documentAmount, 800);
    assert.equal(multiLine.lines.length, 2);
    assert.deepEqual(amounts(multiLine), [300, 500]);
    assert.equal(
      multiLine.lines.reduce((sum, line) => sum + line.amount, 0),
      800,
    );
    assert.match(multiLine.ordersText, /13122/);
    assert.ok(multiLine.lines.every((line) => line.verification === '通过'));

    const singleLine = await service.getDocument(documents.singleLine);
    assert.equal(singleLine.documentNumber, '001');
    assert.equal(singleLine.documentAmount, 3000);
    assert.equal(singleLine.lines.length, 1);
    assert.equal(singleLine.lines[0].quantity, 71.5);
    assert.match(singleLine.lines[0].ordersText, /13325/);
    assert.equal(singleLine.lines[0].amount, 3000);

    const pendingOrder = await service.getDocument(documents.pendingOrder);
    assert.equal(pendingOrder.documentNumber, '195348');
    assert.equal(pendingOrder.documentAmount, 2000);
    assert.equal(pendingOrder.lines.length, 1);
    assert.equal(pendingOrder.lines[0].ordersText, '');

    console.log(
      JSON.stringify(
        {
          ok: true,
          checked: [
            {
              documentNumber: multiLine.documentNumber,
              lines: multiLine.lines.length,
              lineAmounts: amounts(multiLine),
              orders: multiLine.ordersText,
            },
            {
              documentNumber: singleLine.documentNumber,
              lines: singleLine.lines.length,
              quantity: singleLine.lines[0].quantity,
              amount: singleLine.lines[0].amount,
              orders: singleLine.lines[0].ordersText,
            },
            {
              documentNumber: pendingOrder.documentNumber,
              lines: pendingOrder.lines.length,
              orders: pendingOrder.lines[0].ordersText || null,
            },
          ],
        },
        null,
        2,
      ),
    );
  } finally {
    await app.close().catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('Database not initialized')) throw error;
    });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
