import React, { useEffect, useState } from 'react';
import { Calculator, Edit3, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { validateAtwater } from '../core/atwater';
import { CmsFoodRecord } from '../types/models';

export const FoodsPage: React.FC = () => {
  const { actor, service, checkPermission, handleServiceError } = useAuth();
  const [foods, setFoods] = useState<CmsFoodRecord[]>([]);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Hidangan Utama');
  const [yoloClass, setYoloClass] = useState('');
  const [calories, setCalories] = useState('165');
  const [protein, setProtein] = useState('31');
  const [carbs, setCarbs] = useState('0');
  const [fat, setFat] = useState('3.6');
  const [maxDeviationPercent, setMaxDeviationPercent] = useState(30);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!actor || !checkPermission('foods:read')) return;
    Promise.all([service.listFoods(actor), checkPermission('foods:write') ? service.getSystemConfig(actor) : null])
      .then(([foodRows, cfg]) => {
        setFoods(foodRows);
        if (cfg) setMaxDeviationPercent(cfg.atwater_max_deviation_percent);
      })
      .catch(handleServiceError);
  }, [actor, service, checkPermission, handleServiceError]);

  if (!actor || !checkPermission('foods:read')) {
    return (
      <div className="neo-card" role="alert">
        Akses Ditolak: Hanya Admin dan Super Admin yang diizinkan mengelola Katalog Makanan & Nutrisi.
      </div>
    );
  }

  const numericInput = {
    calories_per_100g: Number(calories),
    protein_per_100g: Number(protein),
    carbs_per_100g: Number(carbs),
    fat_per_100g: Number(fat),
  };

  const liveAtwater = validateAtwater(numericInput, maxDeviationPercent);

  const resetForm = () => {
    setEditingId(undefined);
    setName('');
    setCategory('Hidangan Utama');
    setYoloClass('');
    setCalories('165');
    setProtein('31');
    setCarbs('0');
    setFat('3.6');
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    try {
      const saved = await service.upsertFood(actor, {
        id: editingId,
        name,
        category,
        yolo_class: yoloClass,
        ...numericInput,
        is_active: true,
      });
      setFoods((prev) => {
        const exists = prev.some((f) => f.id === saved.id);
        return exists ? prev.map((f) => (f.id === saved.id ? saved : f)) : [saved, ...prev];
      });
      setFormSuccess(`Makanan "${saved.name}" berhasil disimpan (Deviasi Atwater: ${liveAtwater.deviationPercent}%).`);
      resetForm();
    } catch (err) {
      if (err instanceof Error) {
        setFormError(err.message);
      } else {
        handleServiceError(err);
      }
    }
  };

  const handleDelete = async (foodId: string) => {
    try {
      await service.deleteFood(actor, foodId);
      setFoods((prev) => prev.filter((f) => f.id !== foodId));
      setFormSuccess('Data makanan berhasil dihapus.');
    } catch (err) {
      handleServiceError(err);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="neo-card">
        <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900 }}>
          Katalog Makanan (Per 100g) & Simulator Formula Atwater
        </h2>
        <p style={{ margin: '0.25rem 0 0', fontSize: '0.86rem', color: 'var(--neo-ink-secondary)' }}>
          Setiap entri divalidasi dengan rumus energi Atwater <strong>4P + 4C + 9F</strong> (toleransi deviasi maksimum 30%).
        </p>
      </div>

      {formError && (
        <div
          role="alert"
          data-testid="food-form-error"
          className="neo-card"
          style={{ background: 'var(--neo-alert)', color: '#FFFFFF', fontWeight: 800 }}
        >
          {formError}
        </div>
      )}

      {formSuccess && (
        <div
          role="status"
          data-testid="food-form-success"
          className="neo-card"
          style={{ background: 'var(--neo-lime)', fontWeight: 800 }}
        >
          {formSuccess}
        </div>
      )}

      {checkPermission('foods:write') && <div className="neo-grid-2">
        <form className="neo-card" onSubmit={(e) => void handleSubmit(e)}>
          <h3 style={{ marginTop: 0, fontWeight: 900 }}>
            {editingId ? 'Perbarui Data Makanan' : 'Tambah Makanan Baru'}
          </h3>

          <div style={{ marginBottom: '0.75rem' }}>
            <label htmlFor="food-name" className="neo-label">
              Nama Makanan
            </label>
            <input
              id="food-name"
              data-testid="input-food-name"
              type="text"
              required
              className="neo-input"
              placeholder="Contoh: Rendang Daging Sapi"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
            <div>
              <label htmlFor="food-category" className="neo-label">
                Kategori
              </label>
              <input
                id="food-category"
                data-testid="input-food-category"
                type="text"
                required
                className="neo-input"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="food-yolo" className="neo-label">
                Label Kelas YOLO
              </label>
              <input
                id="food-yolo"
                data-testid="input-food-yolo"
                type="text"
                required
                className="neo-input"
                placeholder="rendang_sapi"
                value={yoloClass}
                onChange={(e) => setYoloClass(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '1rem' }}>
            <div>
              <label htmlFor="food-cal" className="neo-label">
                Kalori (kkal / 100g)
              </label>
              <input
                id="food-cal"
                data-testid="input-food-calories"
                type="number"
                step="0.1"
                required
                className="neo-input"
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="food-prot" className="neo-label">
                Protein (g / 100g)
              </label>
              <input
                id="food-prot"
                data-testid="input-food-protein"
                type="number"
                step="0.1"
                required
                className="neo-input"
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="food-carb" className="neo-label">
                Karbohidrat (g / 100g)
              </label>
              <input
                id="food-carb"
                data-testid="input-food-carbs"
                type="number"
                step="0.1"
                required
                className="neo-input"
                value={carbs}
                onChange={(e) => setCarbs(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="food-fat" className="neo-label">
                Lemak (g / 100g)
              </label>
              <input
                id="food-fat"
                data-testid="input-food-fat"
                type="number"
                step="0.1"
                required
                className="neo-input"
                value={fat}
                onChange={(e) => setFat(e.target.value)}
              />
            </div>
          </div>

          <button
            type="submit"
            data-testid="btn-save-food"
            className="neo-btn neo-btn-lime"
            style={{ width: '100%' }}
          >
            <Plus size={16} />
            <span>{editingId ? 'Simpan Perubahan Makanan' : 'Simpan ke Katalog'}</span>
          </button>
        </form>

        <div className="neo-card" style={{ background: liveAtwater.isValid ? 'var(--neo-recess)' : 'var(--neo-hazard)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <Calculator size={18} />
            <h3 style={{ margin: 0, fontWeight: 900 }}>Live Atwater Validator (4P + 4C + 9F)</h3>
          </div>
          <p className="tabular-nums" style={{ fontSize: '0.95rem', fontWeight: 800 }}>
            Estimasi Kalori Atwater: <span data-testid="atwater-expected">{liveAtwater.expectedCalories}</span> kkal
          </p>
          <p className="tabular-nums" style={{ fontSize: '0.95rem', fontWeight: 800 }}>
            Deviasi Input vs Rumus: <span data-testid="atwater-deviation">{liveAtwater.deviationPercent}%</span>
          </p>
          <div style={{ marginTop: '0.75rem' }}>
            {liveAtwater.isValid ? (
              <span className="neo-badge neo-badge-green" data-testid="atwater-status-badge">
                VALID (LULUS TOLERANSI ATWATER)
              </span>
            ) : (
              <div>
                <span className="neo-badge neo-badge-alert" data-testid="atwater-status-badge">
                  TIDAK VALID
                </span>
                <p style={{ marginTop: '0.5rem', fontWeight: 800, fontSize: '0.85rem' }}>
                  {liveAtwater.errorMessage}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>}

      <div className="neo-table-wrap">
        <table className="neo-table">
          <thead>
            <tr>
              <th>Nama Makanan</th>
              <th>Kategori & YOLO</th>
              <th>Kalori</th>
              <th>Protein</th>
              <th>Karbo</th>
              <th>Lemak</th>
              {checkPermission('foods:write') && <th>Tindakan</th>}
            </tr>
          </thead>
          <tbody>
            {foods.map((f) => (
              <tr key={f.id} data-testid={`food-row-${f.id}`}>
                <td style={{ fontWeight: 800 }}>{f.name}</td>
                <td>
                  <div>{f.category}</div>
                  <code style={{ fontSize: '0.75rem' }}>{f.yolo_class}</code>
                </td>
                <td>{f.calories_per_100g} kkal</td>
                <td>{f.protein_per_100g} g</td>
                <td>{f.carbs_per_100g} g</td>
                <td>{f.fat_per_100g} g</td>
                {checkPermission('foods:write') && <td>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button
                      type="button"
                      className="neo-btn"
                      onClick={() => {
                        setEditingId(f.id);
                        setName(f.name);
                        setCategory(f.category);
                        setYoloClass(f.yolo_class);
                        setCalories(String(f.calories_per_100g));
                        setProtein(String(f.protein_per_100g));
                        setCarbs(String(f.carbs_per_100g));
                        setFat(String(f.fat_per_100g));
                      }}
                    >
                      <Edit3 size={14} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`btn-delete-food-${f.id}`}
                      className="neo-btn neo-btn-alert"
                      onClick={() => void handleDelete(f.id)}
                    >
                      <Trash2 size={14} />
                      <span>Hapus</span>
                    </button>
                  </div>
                </td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
