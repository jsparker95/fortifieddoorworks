import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { accessDatabase, asUser, identities } from "./access-db";

test("standard hardware groups save catalog references and quantities atomically", async () => {
  const db = await accessDatabase();
  try {
    const group = "00000000-0000-4000-8000-000000000096";
    const category = "00000000-0000-4000-8000-000000000097";
    const hinge = "00000000-0000-4000-8000-000000000098";
    const lever = "00000000-0000-4000-8000-000000000099";
    await db.query("insert into catalogs (id, category, value) values ($1, 'Hardware components', 'Hinge'), ($2, 'Hardware components', 'Lever')", [hinge, lever]);
    await db.exec(await readFile("supabase/migrations/20261229194344_standard_hardware_groups.sql", "utf8"));

    const seeds = await db.query<{ value: string }>("select value from catalogs where category = 'Standard Hardware Group Categories'");
    assert.equal(seeds.rows.length, 17);
    assert.ok(seeds.rows.some(row => row.value === "Lever Only"));
    assert.ok(seeds.rows.some(row => row.value === "Vertical Rod Fire"));

    await asUser(db, identities.manager);
    await db.query("insert into catalogs (id, category, value) values ($1, 'Standard Hardware Group Categories', 'Test category')", [category]);
    await db.query("update catalogs set accessory = 'Kit', type = 'C', prep = 'PC' where id = $1", [lever]);
    const save = (name: string, categoryId: string, parts: { component_id: string; quantity: number }[]) =>
      db.query("select save_standard_hardware_group($1, $2, $3, $4)", [group, name, categoryId, JSON.stringify(parts)]);
    const parts = [{ component_id: hinge, quantity: 3 }, { component_id: lever, quantity: 1 }];
    await save("Interior", category, parts);
    await save("Interior", category, [{ component_id: lever, quantity: 2 }]);
    await db.query("update catalogs set value = 'Renamed category' where id = $1", [category]);

    await assert.rejects(save("Bad quantity", category, [{ component_id: lever, quantity: 0 }]), /check constraint/);
    await assert.rejects(save("Bad component", category, [{ component_id: category, quantity: 1 }]), /foreign key/);
    await assert.rejects(save("Bad category", hinge, parts), /foreign key/);
    await assert.rejects(db.query("delete from catalogs where id = $1", [category]), /foreign key/);
    await assert.rejects(db.query("delete from catalogs where id = $1", [lever]), /foreign key/);

    await asUser(db, identities.operator);
    const stored = await db.query(`select g.name, cat.value as category, line.quantity, c.accessory, c.type, c.prep
      from standard_hardware_groups g
      join standard_hardware_group_components line on line.group_id = g.id
      join catalogs cat on cat.id = g.category_id
      join catalogs c on c.id = line.component_id where g.id = $1`, [group]);
    assert.deepEqual(stored.rows, [{ name: "Interior", category: "Renamed category", quantity: 2, accessory: "Kit", type: "C", prep: "PC" }]);
    await assert.rejects(save("Operator edit", category, parts), /row-level security/);

    await asUser(db, identities.outsider);
    assert.deepEqual((await db.query("select * from standard_hardware_groups")).rows, []);
    assert.deepEqual((await db.query("select * from standard_hardware_group_components")).rows, []);
  } finally {
    await db.close();
  }
});
