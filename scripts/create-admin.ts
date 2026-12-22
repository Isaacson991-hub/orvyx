/**
 * Cria uma conta de administrador ou promove uma conta existente.
 * Uso: npm run admin:create -- --email admin@exemplo.com --name "Admin" --password "Senha forte 123"
 * Alternativa por ambiente: ORVYX_ADMIN_EMAIL, ORVYX_ADMIN_NAME, ORVYX_ADMIN_PASSWORD
 * A senha nunca é exibida nem gravada em log; apenas o hash PBKDF2 é armazenado.
 */
import { ensureMigrated } from "../database";
import { hashPassword } from "../lib/password";
import { logAudit } from "../lib/audit";
import { requireEmail, requirePassword, requireString } from "../lib/validation";
import { nowIso } from "../database/types";

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return undefined;
}

async function main() {
  const emailRaw = argValue("--email") ?? process.env.ORVYX_ADMIN_EMAIL;
  const nameRaw = argValue("--name") ?? process.env.ORVYX_ADMIN_NAME ?? "Administrador";
  const passwordRaw = argValue("--password") ?? process.env.ORVYX_ADMIN_PASSWORD;

  if (!emailRaw || !passwordRaw) {
    console.error("Uso: npm run admin:create -- --email <e-mail> --name <nome> --password <senha>");
    console.error("A senha precisa ter 8+ caracteres, com letras e números.");
    process.exit(1);
  }

  const email = requireEmail(emailRaw);
  const name = requireString(nameRaw, "name", { min: 2, max: 80 });
  const password = requirePassword(passwordRaw, "senha do administrador");

  const db = await ensureMigrated();
  const existing = await db.get<{ id: string; role: string }>("SELECT id, role FROM users WHERE email = ?", [email]);
  const now = nowIso();

  if (existing) {
    await db.run("UPDATE users SET name = ?, password_hash = ?, role = 'admin', updated_at = ? WHERE id = ?", [
      name,
      await hashPassword(password),
      now,
      existing.id,
    ]);
    await db.run("DELETE FROM sessions WHERE user_id = ?", [existing.id]);
    await logAudit(existing.id, "admin.promote_cli", "user", existing.id, null, { previousRole: existing.role });
    console.log(`Conta existente atualizada para administrador: ${email}. Sessões antigas encerradas.`);
  } else {
    const id = crypto.randomUUID();
    await db.run(
      "INSERT INTO users (id, email, name, password_hash, role, recovery_code_hash, created_at, updated_at) VALUES (?, ?, ?, ?, 'admin', NULL, ?, ?)",
      [id, email, name, await hashPassword(password), now, now],
    );
    await db.run("INSERT OR IGNORE INTO user_settings (user_id, updated_at) VALUES (?, ?)", [id, now]);
    await logAudit(id, "admin.create_cli", "user", id, null, {});
    console.log(`Conta de administrador criada: ${email}.`);
    console.log("Entre com a senha definida e gere um código de recuperação em Configurações → Segurança.");
  }
  db.close?.();
}

main().catch((error) => {
  console.error("Falha ao criar administrador:", error instanceof Error ? error.message : error);
  process.exit(1);
});
