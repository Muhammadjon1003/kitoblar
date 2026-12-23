import assert from 'node:assert/strict';

interface OrderInput {
  studentId: string;
  groupId: string;
  bookId: string;
  comment?: string;
  requestApproval?: boolean;
  userRole?: string;
}

function evaluateOrderStatus(
  item: OrderInput,
  blockedStudentIds: Set<string>,
  rawRole: string
): { status: 'CREATED' | 'PENDING_APPROVAL'; comment: string } {
  const role = rawRole.trim().toUpperCase();
  const isPrivilegedRole = role === 'SUPER_ADMIN' || role === 'MANAGER';
  const needsApproval = blockedStudentIds.has(item.studentId) && !isPrivilegedRole;
  return {
    status: needsApproval ? 'PENDING_APPROVAL' : 'CREATED',
    comment: needsApproval
      ? `[90-kun ruxsat so'rovi] ${item.comment ?? ''}`.trim()
      : (item.comment ?? ''),
  };
}

function canApproveOrReject(rawRole: string): boolean {
  const role = rawRole.trim().toUpperCase();
  return role === 'SUPER_ADMIN' || role === 'MANAGER';
}

// Test 1: Student WITHOUT a recent order goes straight to CREATED
{
  const result = evaluateOrderStatus(
    { studentId: 's-new', groupId: 'g1', bookId: 'b1' },
    new Set(['s-blocked']),
    'TEACHER'
  );
  assert.equal(result.status, 'CREATED');
  assert.equal(result.comment, '');
}

// Test 2: Student WITH a recent order submitted by TEACHER gets PENDING_APPROVAL
{
  const result = evaluateOrderStatus(
    { studentId: 's-blocked', groupId: 'g1', bookId: 'b1', comment: 'Urgent', requestApproval: true },
    new Set(['s-blocked']),
    'TEACHER'
  );
  assert.equal(result.status, 'PENDING_APPROVAL');
  assert.equal(result.comment, "[90-kun ruxsat so'rovi] Urgent");
}

// Test 3: Student WITH a recent order submitted by SUPER_ADMIN bypasses to CREATED
{
  const result = evaluateOrderStatus(
    { studentId: 's-blocked', groupId: 'g1', bookId: 'b1' },
    new Set(['s-blocked']),
    'SUPER_ADMIN'
  );
  assert.equal(result.status, 'CREATED');
}

// Test 4: Student WITH a recent order submitted by MANAGER bypasses to CREATED
{
  const result = evaluateOrderStatus(
    { studentId: 's-blocked', groupId: 'g1', bookId: 'b1' },
    new Set(['s-blocked']),
    'MANAGER'
  );
  assert.equal(result.status, 'CREATED');
}

// Test 5: Only SUPER_ADMIN and MANAGER can approve/reject
{
  assert.equal(canApproveOrReject('SUPER_ADMIN'), true);
  assert.equal(canApproveOrReject('MANAGER'), true);
  assert.equal(canApproveOrReject('manager'), true);
  assert.equal(canApproveOrReject('TEACHER'), false);
  assert.equal(canApproveOrReject('CASHIER'), false);
  assert.equal(canApproveOrReject(''), false);
}

console.log('All 5 order approval tests passed.');
