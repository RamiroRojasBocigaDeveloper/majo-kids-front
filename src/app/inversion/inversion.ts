import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ReporteService, EstadisticasInversionResponse, InversionProducto, GastoResponse } from '../reportes/reporte';
import { CompraMercancia, CompraMercanciaService } from '../compras-mercancia/compra-mercancia';
import { ToastService } from '../shared/toast.service';

interface GastoSubcategoria {
  categoria: string;
  monto: number;
  pct: number;
}

@Component({
  selector: 'app-inversion',
  standalone: true,
  imports: [CommonModule, RouterModule, MatCardModule, MatButtonModule, MatIconModule, MatProgressBarModule],
  templateUrl: './inversion.html',
  styleUrl: './inversion.css',
})
export class Inversion implements OnInit {
  private reporteService = inject(ReporteService);
  private compraMercanciaService = inject(CompraMercanciaService);
  private toast = inject(ToastService);

  data = signal<EstadisticasInversionResponse | null>(null);
  loading = signal(false);
  compras = signal<CompraMercancia[]>([]);
  showCompras = signal(true);
  showEntradas = signal(true);
  showGastos = signal(false);

  entradasIniciales = computed<InversionProducto[]>(() =>
    [...(this.data()?.entradasInicialesPorProducto ?? [])].sort((a, b) => b.monto - a.monto)
  );

  gastos = computed<GastoSubcategoria[]>(() => {
    const list = Object.entries(this.data()?.gastosOperativosPorSubcategoria ?? {}).map(
      ([categoria, monto]) => ({ categoria, monto })
    );
    const max = Math.max(...list.map((g) => g.monto), 1);
    return list
      .map((g) => ({ ...g, pct: (g.monto / max) * 100 }))
      .sort((a, b) => b.monto - a.monto);
  });

  gastosDetalle = computed<GastoResponse[]>(() => this.data()?.gastosOperativosDetalle ?? []);

  inversionTotal = computed(() => {
    const d = this.data();
    return (d?.inversionMercanciaTotal ?? 0) + (d?.gastosOperativos ?? 0);
  });

  gananciaPotencial = computed(() => {
    const d = this.data();
    return (d?.valorInventarioVenta ?? 0) - (d?.valorInventarioActual ?? 0);
  });

  fechaGasto(gasto: GastoResponse): string {
    return gasto.fechaRegistroManual || gasto.createdAt;
  }

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.loading.set(true);
    this.reporteService.obtenerInversionGlobal().subscribe({
      next: (res) => {
        this.data.set(res);
        this.loading.set(false);
      },
      error: (err) => this.manejarError(err),
    });

    this.compraMercanciaService.listar().subscribe({
      next: (res) => this.compras.set(res),
      error: () => this.compras.set([]),
    });
  }

  unidades(compra: CompraMercancia): number {
    return (compra.lineas ?? []).reduce((sum, l) => sum + Number(l.cantidad || 0), 0);
  }

  productoPrincipal(compra: CompraMercancia): string {
    if (compra.lineas && compra.lineas.length > 0) {
      const p = compra.lineas[0];
      const extra = compra.lineas.length > 1 ? ` (+${compra.lineas.length - 1} más)` : '';
      return `${p.productoNombre || 'Producto'} (${p.referencia || 'S/R'})${extra}`;
    }
    return compra.descripcion || compra.proveedor || 'Compra de mercancía';
  }

  metodoLabel(metodo: string): string {
    if (metodo === 'EFECTIVO') return 'Efectivo';
    if (metodo === 'TRANSFERENCIA') return 'Transferencia';
    return '—';
  }

  private manejarError(err: any) {
    this.loading.set(false);
    let msg = 'No se pudieron cargar las estadísticas de inversión';
    if (err.status === 403) {
      msg = 'No tienes permisos para ver esta información (se requiere rol Administrador)';
    } else if (err.status === 500) {
      msg = 'Error interno del servidor al calcular la inversión';
    } else if (err.status === 0) {
      msg = 'No se pudo conectar con el servidor. ¿Está el backend encendido?';
    }
    console.error('Error en inversión:', err);
    this.toast.error(msg, 'Error');
  }
}
